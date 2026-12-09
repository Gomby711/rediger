// Which apps open a file, decided from its name (and its type when the name has no extension). Nothing is read from
// the file itself. Each entry lists apps best first, with a few words on what that app does with the file.
type Match = [slug: string, why: string];

const RAW = ["cr2", "cr3", "crw", "nef", "nrw", "arw", "srf", "sr2", "dng", "raf", "orf", "rw2", "pef", "srw", "x3f", "3fr", "iiq", "erf", "kdc", "mrw"];
const BY_EXT: [string[], Match[]][] = [
  [["psd", "psb"], [["photocraft", "Opens every layer, mask and adjustment, and saves back to PSD."]]],
  [RAW, [["lightcraft", "Develops the raw file without touching the original."]]],
  [["jpg", "jpeg", "png", "webp"], [
    ["photocraft", "Retouch and compose it in layers."],
    ["compressor", "Shrink it, comparing quality side by side."],
    ["lightcraft", "Adjust light and colour non-destructively."],
    ["imagetopdf", "Turn it into a print-ready PDF page."],
    ["moodboard", "Pin it to a board with notes and colours."],
    ["fontfinder", "Find the font in its lettering."],
    ["fileconverter", "Convert it to another picture format."],
    ["upscaler", "Enlarge it with AI, adding real detail."],
  ]],
  [["tif", "tiff", "heic", "heif"], [
    ["imagetopdf", "Turn it into a print-ready PDF page at its exact DPI."],
    ["photocraft", "Retouch and compose it in layers."],
    ["lightcraft", "Adjust light and colour non-destructively."],
  ]],
  [["gif", "bmp", "avif"], [["photocraft", "Retouch and compose it in layers."], ["compressor", "Shrink it, comparing quality side by side."], ["moodboard", "Pin it to a board with notes and colours."], ["fileconverter", "Convert it to another picture format."], ["upscaler", "Enlarge it with AI, adding real detail."]]],
  [["mp4", "mov", "m4v", "mkv", "webm"], [["filmcraft", "Cut it on a timeline with colour and sound."], ["effectcraft", "Use it as footage in an animated composition."], ["compressor", "Trim, crop and re-encode it smaller."], ["framegrabber", "Save any frame as a full-quality still."], ["fileconverter", "Convert it to another format, a GIF or just its sound."]]],
  [["wav", "mp3", "aac", "m4a", "flac", "ogg", "aif", "aiff", "mid", "midi"], [["soundcraft", "Edit, mix and bounce it in a multitrack session."], ["fileconverter", "Convert it to MP3, M4A, WAV, FLAC or OGG."]]],
  [["docx", "doc", "rtf", "odt", "txt", "md"], [["wordcraft", "Edit it with the Word ribbon, styles and track changes."]]],
  [["xlsx", "xls", "xlsm", "csv", "tsv", "ods"], [["gridcraft", "Work with it using Excel-style formulas, tables and charts."]]],
  [["pptx", "ppt", "odp"], [["deckcraft", "Edit the slides and present full screen."]]],
  [["pdf"], [["pdfcraft", "Read, combine, split or secure it."], ["vectorcraft", "Open its pages as editable vector artwork."]]],
  [["svg", "svgz", "ai", "eps", "dxf"], [["vectorcraft", "Edit its paths, shapes and colours as vector artwork."], ["figcraft", "Bring it into an interface design as editable layers."]]],
  [["fig", "interface"], [["figcraft", "Open its pages, components and prototypes to keep designing."]]],
  [["lottie"], [["effectcraft", "Open the animation as a composition and keep animating it."]]],
];
// A file with no extension falls back on its type, using the same answer as a typical file of that kind.
const like = (ext: string) => BY_EXT.find(([exts]) => exts.includes(ext))![1];
const BY_TYPE: [RegExp, Match[]][] = [
  [/^image\//, like("jpg")],
  [/^video\//, like("mp4")],
  [/^audio\//, like("wav")],
  [/^text\//, like("txt")],
];

export const extOf = (name: string) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? "").toLowerCase();

export function appsFor(file: { name: string; type: string }): Match[] {
  const ext = extOf(file.name);
  const hit = BY_EXT.find(([exts]) => exts.includes(ext));
  if (hit) return hit[1];
  return BY_TYPE.find(([re]) => re.test(file.type))?.[1] ?? [];
}

/** The kinds of file each group of apps handles, for the "nothing opens this" message. */
export const KNOWN = ["SVG", "AI", "Lottie", "PSD", "JPEG", "PNG", "TIFF", "HEIC", "Raw photos", "MP4", "MOV", "WAV", "MP3", "DOCX", "XLSX", "CSV", "PPTX", "PDF"];
