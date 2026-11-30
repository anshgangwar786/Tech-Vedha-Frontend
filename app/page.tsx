import type { Metadata } from "next";
import Blueprint from "@/components/home/Blueprint";
import Contact from "@/components/home/Contact";
import Hero from "@/components/home/Hero";
import Pillars from "@/components/home/Pillars";
import Process from "@/components/home/Process";
import Security from "@/components/home/Security";
import Services from "@/components/home/Services";
import Testimonials from "@/components/home/Testimonials";
import WhyTechVedha from "@/components/home/WhyTechVedha";
import Faq from "@/components/ui/Faq";
import JsonLd from "@/components/ui/JsonLd";
import { faqJsonLd, pageMetadata } from "@/lib/seo";
import { getHome, getSite } from "@/server/content";
import { PageSeo } from "@/components/seo/SeoTags";

/** Title, description and keywords from Homepage → SEO in the admin. */
export async function generateMetadata(): Promise<Metadata> {
  const [{ seo }, { SITE }] = await Promise.all([getHome(), getSite()]);
  return pageMetadata({ ...seo, path: "/", absoluteTitle: true, site: SITE });
}

/** Every section reads the homepage's own content (Homepage in the admin), top to bottom. */
export default async function HomePage() {
  const { faq, stories, contact } = await getHome();
  const faqItems = faq.items.filter((item) => item.question.trim() && item.answer.trim());
  return (
    <>
      {/* Only answered questions; no FAQPage at all when there are none. */}
      <JsonLd data={faqItems.length ? [faqJsonLd(faqItems)] : []} />
      <PageSeo path={"/"} />
      <Hero />
      <Blueprint />
      <Services />
      <WhyTechVedha />
      <Security />
      <Process />
      <Pillars />
      <Testimonials content={stories} />
      <Faq content={faq} />
      <Contact content={contact} />
    </>
  );
}
