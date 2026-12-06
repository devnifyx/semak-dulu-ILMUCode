import { Suspense } from "react";
import { Checker } from "./_components/Checker";
import { startScreen } from "./_components/screens";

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
