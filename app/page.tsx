import { createClient } from "@/utils/supabase/server";
import { cookies } from "next/headers";

export default async function Home() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data: todos } = await supabase.from("todos").select();

  return (
    <main className="bg-darkbg text-textlight">
      <header className="bg-darkbg flex items-center justify-between px-6 h-16 border-b broder-hairline">
        <img
          src="/jaycare-logo-white.png"
          alt="JayCare"
          width={120}
          height={32}
        ></img>
        <nav className="flex items-center gap-6">
          <a href="#features" className="text-navy font-medium">
            Features
          </a>
          <a href="#Safety" className="text-navy font-medium">
            Saftey
          </a>
          <a href="#Pilot" className="text-navy font-medium">
            Pilot
          </a>
          <a href="How it works" className="text-navy font-medium">
            How it works
          </a>
          <a href="#Waitlist" className="text-white font-mediunm">
            Watch Demo
          </a>
        </nav>
      </header>
      <p>Clear discharge summaries, Semt securley to patients.</p>
      <ul>
        {todos?.map((todo) => (
          <li key={todo.id}>{todo.name}</li>
        ))}
      </ul>
    </main>
  );
}
