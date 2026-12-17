"use client";
import { useEffect } from "react";

export default function Root() {
  useEffect(() => {
    const l = localStorage.getItem("edc_locale") === "th" ? "th" : "en";
    location.replace(`/${l}`);
  }, []);
  return null;
}
