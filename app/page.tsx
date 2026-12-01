import { Suspense } from "react";
import { Checker } from "./_components/Checker";
import { startScreen } from "./_components/screens";

// The screen comes from the address (?skrin=semak | nombor | keputusan, see screens.ts), read on the
// server so a refresh opens the same screen straight away, without showing the welcome screen first.
export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={null}>
      <HomeScreen searchParams={searchParams} />
    </Suspense>
  );
}

async function HomeScreen({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { skrin } = await searchParams;
  return <Checker start={startScreen(skrin)} />;
}
