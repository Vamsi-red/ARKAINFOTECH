import { getContent } from "@/lib/content";
import { getCourses, inr } from "@/lib/catalog";
import OfferPopup from "./OfferPopup";
import { isNewYear } from "./NewYear";

// Server wrapper: loads the popup settings and course list, renders nothing when switched off.
export default async function OfferPopupSlot() {
  const [{ offer_popup: offer, contact }, courses] = await Promise.all([getContent(), getCourses()]);
  if (!offer || offer.enabled.trim().toLowerCase() !== "yes" || !offer.title) return null;
  return <OfferPopup festive={isNewYear()} offer={offer} whatsapp={contact.whatsapp} courses={courses.map((c) => ({ id: c.id, label: `${c.title} (${inr(c.fee)})` }))} />;
}
