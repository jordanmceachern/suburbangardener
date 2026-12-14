import Greeting from "../components/Greeting";
import BannerSection from "../components/BannerSection";
import CustomBuildSection from "../components/CustomBuildSection";
import HomePostsSection from "../components/posts/HomePostsSection";

// Renders the Home home-area UI.
export default function Home() {
  return (
    <main className="min-h-screen p-8 bg-background-light dark:bg-background-dark">
      <div className="max-w-4xl mx-auto space-y-8">
        <BannerSection />

        <Greeting />

        <CustomBuildSection className="mt-8" />

        <HomePostsSection className="mt-12" />
      </div>
    </main>
  );
}
