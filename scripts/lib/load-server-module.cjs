const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Module = require("node:module");
const babel = require("next/dist/compiled/babel/bundle");

// Run the application's plain-JS server modules from a Node maintenance script,
// preserving @/ aliases and one shared module cache without a Next dev server.
function createServerModuleLoader({ root = path.resolve(__dirname, "../.."), overrides = {} } = {}) {
  const cache = new Map();
  const nativeRequire = Module.createRequire(path.join(root, "package.json"));
  function load(filename) {
    let absolute = path.isAbsolute(filename) ? filename : path.resolve(root, filename);
    if (!path.extname(absolute)) absolute += ".js";
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const loadedModule = { exports: {}, filename: absolute };
    cache.set(absolute, loadedModule);
    const source = fs.readFileSync(absolute, "utf8");
    const code = babel.core().transformSync(source, {
      plugins: [babel.pluginTransformModulesCommonjs()], configFile: false, babelrc: false,
      filename: absolute,
    }).code;
    const localRequire = (specifier) => {
      if (Object.hasOwn(overrides, specifier)) return overrides[specifier];
      if (specifier.startsWith("@/")) return load(path.join(root, "src", specifier.slice(2)));
      if (specifier.startsWith(".")) return load(path.resolve(path.dirname(absolute), specifier));
      return nativeRequire(specifier);
    };
    try {
      const wrapper = vm.runInThisContext(Module.wrap(code), { filename: absolute });
      wrapper(loadedModule.exports, localRequire, loadedModule, absolute, path.dirname(absolute));
    } catch (error) { cache.delete(absolute); throw error; }
    return loadedModule.exports;
  }
  return load;
}

const loadServerModule = createServerModuleLoader();
module.exports = { createServerModuleLoader, loadServerModule };
