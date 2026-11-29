import { displayFont } from "./fonts";
import "@/components/landing/landing.css";
import { AudienceAndStackSection } from "@/components/landing/AudienceAndStackSection";
import { FaqSection } from "@/components/landing/FaqSection";
import { FeaturesSection } from "@/components/landing/FeaturesSection";
import { FinalCtaFooter } from "@/components/landing/FinalCtaFooter";
import { HeroSection } from "@/components/landing/HeroSection";
import { HeroVideo } from "@/components/landing/HeroVideo";
import { HowItWorksSection } from "@/components/landing/HowItWorksSection";
import { KeywordTicker } from "@/components/landing/KeywordTicker";
import { LandingShell } from "@/components/landing/LandingShell";
import { MinuteByMinuteSection } from "@/components/landing/MinuteByMinuteSection";
import { PersonasSection } from "@/components/landing/PersonasSection";
import { ScoringSection } from "@/components/landing/ScoringSection";
import { SITE_LINKS } from "@/components/landing/data";

const SOFTWARE_APPLICATION_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: SITE_LINKS.productName,
  description:
    "Real-time voice-first Group Discussion practice platform with 2 to 10 human and AI participants, a 3D conference room table with 2D toggle, Whisper microphone transcription, live scoring across Relevance, Clarity, Content, and Teamwork, and structured end-of-session reports.",
  applicationCategory: "EducationalApplication",
  operatingSystem: "Web Browser",
  url: SITE_LINKS.liveDemoUrl,
  sameAs: SITE_LINKS.githubUrl,
  license: "https://opensource.org/licenses/MIT",
  isAccessibleForFree: true,
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
  author: {
    "@type": "Person",
    name: SITE_LINKS.builtByName,
  },
  featureList: [
    "2 to 10 participant seats with 10 distinct AI personas",
    "3D conference table with automatic WebGL fallback and 2D toggle",
    "Browser microphone recording transcribed via Groq Whisper with text fallback",
    "Server-generated AI voices via Groq Orpheus with Edge TTS fallback",
    "Raise-hand queue with human priority and server-synced timers",
    "Asynchronous per-turn scoring on Relevance, Clarity, Content, and Teamwork",
    "Moderator controls, live leaderboard, and final evaluation reports",
  ],
};

export default function LandingPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(SOFTWARE_APPLICATION_JSON_LD),
        }}
      />
      <LandingShell
        displayFontClass={displayFont.variable}
        footer={<FinalCtaFooter />}
      >
        <HeroSection videoSlot={<HeroVideo />} />
        <KeywordTicker />
        <HowItWorksSection />
        <MinuteByMinuteSection />
        <ScoringSection />
        <PersonasSection />
        <FeaturesSection />
        <AudienceAndStackSection />
        <FaqSection />
      </LandingShell>
    </>
  );
}
