export type Week = ({ start: number; end: number } | null)[];
export type Service = {
  id: string;
  name: string;
  minutes: number;
  price: number;
  staffIds: string[];
};
export type Artist = {
  id: string;
  name: string;
  specialty: string;
  image: string;
  weekly: Week;
  overrides?: Record<string, Week[number]>;
  profile?: string;
};
export type Look = { id: string; image: string; name: string; managed?: boolean };

// Sample shifts are Sunday-first, in local minutes after midnight.
const hours: Week = Array.from({ length: 7 }, (_, day) =>
  day === 0 ? { start: 660, end: 960 } : { start: 600, end: 1140 });
const artists: Artist[] = [
  { id: "linh-preview", name: "Linh", specialty: "Gel & classic manicures", image: "/media/gel-brush.webp",
    weekly: hours.map((shift, day) => day === 0 || day === 3 ? null : shift) },
  { id: "technician-preview", name: "Mia", specialty: "Fine lines & floral nail art", image: "/media/detail.webp",
    weekly: hours.map((shift, day) => day === 1 || day === 2 ? null : shift) },
  { id: "ava-preview", name: "Ava", specialty: "Dip powder & extensions", image: "/media/extensions.webp",
    weekly: hours.map((shift, day) => day === 4 || day === 5 ? null : shift && { start: 660, end: Math.min(shift.end, 1080) }) },
];
const [linh, mia, ava] = artists.map(artist => artist.id);
const all = [linh, mia, ava];
const services: Service[] = [
  { id: "classic-manicure", name: "Classic Manicure", minutes: 30, price: 25, staffIds: all },
  { id: "gel-manicure", name: "Gel Manicure", minutes: 45, price: 40, staffIds: all },
  { id: "dip-powder", name: "Dip Powder", minutes: 60, price: 50, staffIds: [linh, ava] },
  { id: "pedicure", name: "Classic Pedicure", minutes: 45, price: 40, staffIds: all },
  { id: "gel-pedicure", name: "Gel Pedicure", minutes: 60, price: 55, staffIds: [linh, mia] },
  { id: "mani-pedi", name: "Classic Manicure & Pedicure", minutes: 75, price: 65, staffIds: all },
  { id: "extensions", name: "Acrylic Extensions", minutes: 90, price: 65, staffIds: [ava] },
  { id: "gel-extensions", name: "Gel Extensions", minutes: 90, price: 65, staffIds: [mia, ava] },
  { id: "nail-art", name: "Manicure with Nail Art", minutes: 60, price: 55, staffIds: [linh, mia] },
];

const gallery: Look[] = [
  { id: "cobalt", name: "Cobalt blue with gold foil", image: "/media/cobalt.webp" },
  { id: "pink", name: "Milky pink", image: "/media/pink.webp" },
  { id: "french", name: "Fine French tip", image: "/media/french.webp" },
  { id: "cherry", name: "Deep cherry red", image: "/media/cherry.webp" },
  { id: "floral", name: "Delicate florals", image: "/media/floral.webp" },
];

export const site = {
  name: "Fendi Nail Salon",
  wordmark: "fendi",
  tagline: "Nail Salon · Watertown, MA",
  title: "Fendi Nail Salon | Manicures & Pedicures in Watertown, MA",
  description: "Explore manicures, pedicures and nail art at Fendi Nail Salon on Waverley Avenue in Watertown, Massachusetts.",
  location: "Watertown, MA",
  address: "216 Waverley Ave, Watertown, MA 02472",
  phone: "(617) 612-0000",
  tel: "tel:+16176120000",
  directions: "https://www.google.com/maps/dir/?api=1&destination=Fendi+Nail+Salon%2C+216+Waverley+Ave%2C+Watertown%2C+MA+02472",
  instagram: "",
  email: "",
  timeZone: "America/New_York",
  currency: "USD",
  booking: {
    href: "/book", label: "Book a time",
    intro: "Choose one or more services, then pick an artist and a time that works for you.",
    notice: "Test bookings only. No salon appointment will be made.",
  },
  // The homepage uses sample shifts until the salon confirms its schedules.
  verified: { hours: false, artists: false, schedules: false, services: false },
  hours, services, artists, gallery,
  navigation: [
    { id: "salon", label: "The Salon" }, { id: "services", label: "Services" },
    { id: "artists", label: "Artists" }, { id: "gallery", label: "Gallery" }, { id: "visit", label: "Visit" },
  ],
  unavailable: "Call the salon for current services and availability.",
  profile: "View profile",
  explore: "Explore services",
  media: {
    desktop: { still: "/media/hero.webp", poster: "/media/fendi-desktop.jpg", film: "/media/fendi-desktop.mp4" },
    mobile: { still: "/media/hero-portrait.webp", poster: "/media/fendi-mobile.jpg", film: "/media/fendi-mobile.mp4" },
    salon: "/media/salon.webp",
    visit: "/media/visit.webp",
  },
  captions: [
    { start: 0, end: 1.8, text: "Welcome to Fendi.", italic: "Fendi.", sub: "Nail Salon · Watertown, MA" },
    { start: 2, end: 4, text: "Step inside.", italic: "inside.", sub: "" },
    { start: 4.3, end: 6.8, text: "Down to the last detail.", italic: "last detail.", sub: "Shaping, color & nail art" },
    { start: 7.6, end: Infinity, text: "Find your", emphasis: "shade.", sub: "Manicures, pedicures and nail art on Waverley Avenue." },
  ],
  ribbons: ["Manicures", "Pedicures", "Gel", "Dip Powder", "Nail Art", "Extensions", "Watertown, MA"],
  salon: {
    label: "The salon", heading: "A little time", emphasis: "for you.",
    text: "Some days it’s a sheer pink. Other days it’s cobalt and gold. Bring the photo you’ve been saving or pick a shade when you get here.",
    alt: "A fan of polish shades from soft pink to cherry red",
  },
  menu: {
    label: "Services & prices", heading: "Services &", emphasis: "prices",
    notice: "Sample menu · Call for current prices",
    features: [
      { id: "gel-manicure", slot: "manicure", image: "/media/manicure.webp" },
      { id: "pedicure", slot: "pedicure", image: "/media/pedicure.webp" },
      { id: "dip-powder", slot: "dip", image: "/media/dip.webp" },
      { id: "nail-art", slot: "art", image: "/media/art.webp" },
    ],
  },
  team: { label: "Artists", heading: "Meet the nail", emphasis: "artists", notice: "Sample artists & schedules" },
  portfolio: {
    label: "The gallery", heading: "Which one would", emphasis: "you wear?", notice: "Nail inspiration",
    featured: "cobalt", serviceId: "nail-art", action: "Try this look",
  },
  preview: {
    section: "Booking", heading: "Plan your", emphasis: "visit.",
    label: "Booking preview · Sample availability",
    steps: ["Choose a service", "Choose an artist", "Choose a date and time", "Enter sample details", "Review your visit"],
    anyArtist: "Any available", notice: "Not yet confirmed. Nothing was saved.",
  },
  visit: {
    label: "Visit Fendi", heading: "See you on", emphasis: "Waverley Avenue.",
    notice: "Call to confirm hours", directions: "Get directions", alt: "Nail polish bottles in warm afternoon light",
  },
  top: "Back to top",
};
