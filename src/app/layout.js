// app/layout.js
import { Poppins } from "next/font/google";
import "./globals.css";
import { UserProvider } from "./context/UserContext"; // ✅ import provider
import { LanguageProvider } from "./context/LanguageContext";

// ✅ Add Poppins with all weights
const poppins = Poppins({
  subsets: ["latin"], 
  variable: "--font-poppins",
  weight: [
    "100",
    "200",
    "300",
    "400",
    "500",
    "600",
    "700",
    "800",
    "900"
  ],
  style: "normal",
  display: "swap",
});

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={poppins.variable}>
      <body>
        <UserProvider>
          <LanguageProvider>
          {/* <Header /> */}
          <main className="site-main">{children}</main>
          </LanguageProvider>
          {/* <Footer /> */}
        </UserProvider>
      </body>
    </html>
  );
}
