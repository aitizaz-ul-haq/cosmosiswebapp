// Keep list sizes consistent across the Compliance Officer and Investment Manager dashboards.
export function getDashboardPageSize(role) {
  return role === "supervisor" || role === "rm" ? 10 : 8;
}
