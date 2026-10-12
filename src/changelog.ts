export interface Release {
  version: string;
  date: string;
  title: string;
  description: string;
}

// Newest first. The version shown in the hub is always the first entry.
export const CHANGELOG: Release[] = [
  {
    version: "0.12.1",
    date: "2026-10-11",
    title: "Cleaner loading screens",
    description: "Each app's loading screen now builds the app's own icon with a motion that matches what it does, then shows its name above a progress line in the app's colour. Simpler, quicker to read, and the same feel across every app.",
  },
  {
    version: "0.12.0",
    date: "2026-10-11",
    title: "New loading screens and a new mark",
    description: "Every app opens with its own loading scene drawn from its real tools, followed by a title card, and follows your light or dark choice. The app's name now sits at the top of its window, the hub fades straight into view after its loading screen, and light and dark switch with a circular wipe. Rédiger has a new icon, an R with an editing cursor, in browser tabs and on phone home screens.",
  },
  {
    version: "0.11.1",
    date: "2026-10-11",
    title: "Photo Studio and Light Table",
    description: "The image and photo apps are renamed Photo Studio and Light Table. The new names show on the hub, in every browser tab and inside the apps, and the old addresses still forward to the new ones.",
  },
  {
    version: "0.11.0",
    date: "2026-10-11",
    title: "Image to PDF",
    description: "A new app turns large TIFF, PNG, JPEG and HEIC graphics into one print-ready PDF without changing a single pixel, and replaces CAD in the lineup. The hub and app windows also gain gentler motion, and the Photo Editor no longer shows a storage warning at start-up.",
  },
  {
    version: "0.10.0",
    date: "2026-10-11",
    title: "Simple names, clean addresses, empty starts",
    description: "Apps are named for what they do, and each opens at an address that ends in its own name. Every app now starts empty, with no demo footage, sample decks or placeholder photos, and video and audio apps are built for smoother playback. Original product and team names no longer appear anywhere in the apps.",
  },
  {
    version: "0.9.0",
    date: "2026-10-11",
    title: "Private to each device",
    description: "Your work stays in your own browser and is never sent to a server. A new option erases everything stored on a device and signs out, for shared computers.",
  },
  {
    version: "0.8.0",
    date: "2026-10-11",
    title: "Sign-in, changelog and loading animations",
    description: "A split sign-in with a typed quote, this quiet changelog, and ten loading animations that each act out what their app does.",
  },
  {
    version: "0.7.0",
    date: "2026-10-11",
    title: "Cleaner apps",
    description: "Community and website links are gone from every app, the app logos are replaced with our icons, and the window bar is slimmer.",
  },
  {
    version: "0.6.0",
    date: "2026-10-11",
    title: "Full-width hub and app frames",
    description: "The sidebar sits flush left and the list fills the width. Each app opens inside a Rédiger frame, and the video editor starts again after a build fix.",
  },
  {
    version: "0.5.0",
    date: "2026-10-11",
    title: "Plain English names",
    description: "Pigment, Emulsion, Folio, Plumbline, Reelwork, Overtone, Inkwell, Tally, Lectern and Bindery.",
  },
  {
    version: "0.4.0",
    date: "2026-10-11",
    title: "A calmer look",
    description: "A neutral palette, Geist type, original flat icons, quick open with Ctrl K, sign out, and an empty state for searches.",
  },
  {
    version: "0.3.0",
    date: "2026-10-11",
    title: "Access gate",
    description: "Password sign-in, a 30 minute idle timeout, and lockouts that grow from 5 minutes to a day and beyond.",
  },
  {
    version: "0.2.0",
    date: "2026-10-11",
    title: "Real apps in the browser",
    description: "The ten open-source Craft apps, compiled to WebAssembly and opened in their own windows.",
  },
  {
    version: "0.1.0",
    date: "2026-10-11",
    title: "First launch",
    description: "A hub with a launch button for each app, deployed to Vercel.",
  },
];

export const VERSION = CHANGELOG[0].version;
