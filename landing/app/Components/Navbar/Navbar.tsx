import React from "react";
import DesktopNavbar from "./DesktopNavbar";
import MobileBottomNav from "./MobileBottomNav";
import RouteScrollReset from "./RouteScrollReset";

export default function Navbar() {
  return (
    <>
      <RouteScrollReset />
      <DesktopNavbar />
      <MobileBottomNav />
    </>
  );
}
