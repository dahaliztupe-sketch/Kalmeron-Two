import type { Metadata } from "next";
import StartClient from "./_start-client";

export const metadata: Metadata = {
  title: "ابدأ محادثة جديدة | Kalmeron AI",
  description: "ابدأ محادثة جديدة بالعربية مع كلميرون — تحقق من فكرتك وأعدّ مسودات أولية بمساعدة أدوار ذكاء اصطناعي تجريبية.",
  alternates: { canonical: "/start" },
};

export default function StartPage() {
  return <StartClient />;
}
