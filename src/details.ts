// The longer story of each app, shown in its details window: a line to open with, what it is for, the features that
// matter most, and the files it works with. Keyed by route; `shots` is how many screens are in /gallery.
export interface Details {
  tagline: string;
  about: string[];
  features: [title: string, text: string][];
  formats: string[];
  shots: number;
}

export const DETAILS: Record<string, Details> = {
  "photo-studio": {
    tagline: "Layered image editing, the way professionals already work.",
    about: [
      "Photo Studio is a full image editor built around layers. Stack photos, type, shapes and paint, mask any of them, and keep every colour and tone change live as an adjustment layer you can revisit later.",
      "The tools, panels and shortcuts follow the layout Photoshop users know, and layered PSD files open with their layers intact and save back the same way.",
    ],
    features: [
      ["Layers and masks", "Groups, blend modes, opacity and pixel or vector masks on every layer."],
      ["Adjustment layers", "Curves, levels, hue and more stay editable instead of being baked in."],
      ["Brushes and retouching", "Painting, cloning, healing and selections with feathered edges."],
      ["Type and vectors", "Editable text and pen-drawn shapes that stay sharp at any size."],
      ["Filters", "Blurs, sharpening, noise and distortion, applied to a layer or a selection."],
      ["PSD in and out", "Open layered PSD files and save them again for anyone else's workflow."],
    ],
    formats: ["PSD", "JPEG", "PNG", "WebP"],
    shots: 4,
  },
  "light-table": {
    tagline: "A photo library and raw developer that never touches your originals.",
    about: [
      "Light Table organizes a whole photo library and develops raw files from almost any camera. Every edit is a set of instructions stored beside the picture, so the original file is never changed.",
      "Colour runs through a high-precision pipeline from the sensor data to the export, so highlights, skin tones and gradients survive heavy adjustment.",
    ],
    features: [
      ["Raw development", "Exposure, white balance, tone curves and colour mixing on the sensor data itself."],
      ["Non-destructive", "Undo any edit at any time; the original stays exactly as the camera wrote it."],
      ["Library and albums", "Import, rate, flag, keyword and group photos into albums and smart albums."],
      ["Compare and review", "Side-by-side and before-and-after views for choosing the best frame."],
      ["Presets", "Save a look once and apply it to a whole shoot."],
      ["Export", "Sized, sharpened copies in the formats and colour spaces you need."],
    ],
    formats: ["Camera raw", "DNG", "JPEG", "TIFF", "PNG"],
    shots: 4,
  },
  "page-layout": {
    tagline: "Brochures, magazines and books, laid out page by page.",
    about: [
      "Page Layout is a publishing tool for anything printed or paged. Build spreads from frames, thread text from one frame to the next, and let styles keep a long document consistent.",
      "Choose a page size, set margins and columns, and export finished pages ready for print or screen.",
    ],
    features: [
      ["Threaded text frames", "Long copy flows from frame to frame and page to page."],
      ["Paragraph and character styles", "Change a style once and every heading or caption follows."],
      ["Swatches", "A shared set of colours used across the whole document."],
      ["Pages and masters", "Facing pages, margins, columns and repeating page elements."],
      ["Tables and objects", "Tables, images and shapes placed precisely with guides and rulers."],
      ["Page export", "Finished pages exported for print or for reading on screen."],
    ],
    formats: [],
    shots: 4,
  },
  "video-editor": {
    tagline: "Edit film on a real timeline, with frame-exact timing.",
    about: [
      "Video Editor is a non-linear editor with source and program monitors, a multi-track timeline and the panels and shortcuts editors expect from Premiere Pro.",
      "It handles H.264, HEVC, ProRes and AAC, composites in linear light so colours blend correctly, and keeps every edit on the exact frame so nothing drifts out of sync.",
    ],
    features: [
      ["Multi-track timeline", "Cut, trim, ripple and roll across video and audio tracks."],
      ["Source and program monitors", "Mark in and out points and see the edit as it plays."],
      ["Colour and effects", "Grade, key and composite with effects you can keyframe."],
      ["Titles and graphics", "Text and shapes laid over the picture."],
      ["Sound", "An audio clip mixer with levels and fades for every clip."],
      ["Pro codecs", "H.264, HEVC and ProRes in, and finished exports out."],
    ],
    formats: ["MP4", "MOV", "H.264", "HEVC", "ProRes", "AAC"],
    shots: 4,
  },
  "audio-editor": {
    tagline: "Record, edit and mix audio like a studio.",
    about: [
      "Audio Editor is a multitrack production tool. Record or import audio, arrange it in a session, and shape every track on a full mixer with plugins, sends and automation.",
      "Edit modes, a big transport and a precise grid make fast, accurate editing natural, and MIDI tracks sit alongside audio.",
    ],
    features: [
      ["Multitrack sessions", "Arrange audio and MIDI across as many tracks as the project needs."],
      ["Edit modes", "Shuffle, slip, spot and grid editing for clean, precise cuts."],
      ["Mixer and plugins", "Inserts, sends, panning and levels for every track."],
      ["Automation", "Draw volume, pan and plugin changes over time."],
      ["Recording", "Record from a microphone or interface, with a count-in."],
      ["Bounce", "Mix down a finished file in the format you need."],
    ],
    formats: ["WAV", "MP3", "MIDI"],
    shots: 4,
  },
  "documents": {
    tagline: "A complete word processor with the Word ribbon you know.",
    about: [
      "Documents is a full word processor laid out like Microsoft Word, ribbon and all. Write with a live style gallery, build tables, track changes and leave comments for others.",
      "References, captions and mail merges are built in, and .docx files open and save so documents move freely between people.",
    ],
    features: [
      ["Styles gallery", "Headings, titles and body text from one click, kept consistent throughout."],
      ["Track changes and comments", "Suggest edits and discuss them right in the margin."],
      ["Tables", "Tables with styles, merged cells and repeating header rows."],
      ["References", "Contents, footnotes, captions and citations that update themselves."],
      ["Page design", "Themes, page colour, margins, columns and section breaks."],
      [".docx and PDF", "Open and save Word files, or export a PDF to share."],
    ],
    formats: ["DOCX", "PDF"],
    shots: 4,
  },
  "spreadsheets": {
    tagline: "Formulas, tables and charts that work the way Excel users expect.",
    about: [
      "Spreadsheets brings the Excel way of working to the browser: point-mode formula entry, Paste Special, Format Cells and a ribbon in the familiar places.",
      "Build models with formulas and tables, check them with data validation, and present them with conditional formatting, charts and sparklines.",
    ],
    features: [
      ["Formulas", "Functions with point-and-click references, entered the way Excel works."],
      ["Tables", "Format a range as a table with banding, filters and totals."],
      ["Conditional formatting", "Colour scales, data bars and rules that highlight what matters."],
      ["Charts and sparklines", "Column, line, pie and more, plus tiny in-cell trends."],
      ["Data tools", "Sort, filter and validate data."],
      ["Excel files", "Open and save XLSX, and bring in CSV data."],
    ],
    formats: ["XLSX", "CSV"],
    shots: 4,
  },
  "presentations": {
    tagline: "Slide decks with themes, transitions and full-screen presenting.",
    about: [
      "Presentations is a slide editor in the PowerPoint mould. Start from a theme and layout, add pictures, shapes, tables and charts, and arrange everything precisely on the slide.",
      "Transitions and animations bring a deck to life, and full-screen presenting puts it in front of a room.",
    ],
    features: [
      ["Themes and layouts", "Consistent fonts, colours and slide layouts from the start."],
      ["Pictures and shapes", "Place, crop, align and style anything on the slide."],
      ["Tables and charts", "Data shown clearly without leaving the deck."],
      ["Transitions", "Movement between slides, timed to your talk."],
      ["Animations", "Bring elements in and out in the order you choose."],
      ["PowerPoint files", "Open and save PPTX, and present full screen."],
    ],
    formats: ["PPTX"],
    shots: 4,
  },
  "pdf-editor": {
    tagline: "Read, organize and protect PDFs without sending them anywhere.",
    about: [
      "PDF Editor is a private workbench for PDF files. Read them with faithful rendering, including world scripts, gradients, soft masks and transparency, then reorganize, combine, split, sign and secure them.",
      "Every operation runs on this device, with no uploads, no account and no telemetry.",
    ],
    features: [
      ["Organize pages", "Reorder, rotate, insert, delete and extract pages."],
      ["Combine and split", "Merge several files into one or split one into many."],
      ["Edit and annotate", "Add text, images, links, highlights and comments."],
      ["Fill and sign", "Complete forms and add a signature or initials."],
      ["Protect", "Password-protect a PDF or remove hidden information."],
      ["Convert", "Export to Word, spreadsheets, images, web pages and more."],
    ],
    formats: ["PDF"],
    shots: 4,
  },
  "image-to-pdf": {
    tagline: "Big graphics in, one print-ready PDF out, pixel for pixel.",
    about: [
      "Image to PDF turns large TIFF, PNG, JPEG and HEIC graphics into a single multi-page PDF for print. Every page keeps its exact pixels and DPI, and nothing is resampled behind your back.",
      "After each build a verification table checks every page against its source, so you can hand the file to a printer with confidence.",
    ],
    features: [
      ["Pixel-exact pages", "Each image is placed at its true size, with no resampling."],
      ["DPI preserved", "Print resolution is carried from the file into the PDF."],
      ["Verified output", "Every page is checked against its source after each build."],
      ["Order and settings", "Arrange pages, name the file and choose lossless or target size."],
      ["Large files", "Built for the big graphics print work needs."],
      ["Private", "Everything runs in this browser; nothing is uploaded."],
    ],
    formats: ["TIFF", "PNG", "JPEG", "HEIC"],
    shots: 3,
  },
  "compressor": {
    tagline: "Make images and videos smaller, and see exactly what it costs.",
    about: [
      "Compressor shrinks images and videos with real encoders, MozJPEG, OxiPNG and WebP, and shows the result against the original as you change the settings.",
      "A heat map shows where quality drops, videos can be trimmed, cropped and re-encoded, and a whole batch downloads as one ZIP.",
    ],
    features: [
      ["Real codecs", "MozJPEG, OxiPNG and WebP encoders, tuned live."],
      ["Side-by-side compare", "Drag the divider to compare original and result."],
      ["Quality heat map", "See exactly where detail is lost."],
      ["Resize and palette", "Shrink dimensions or reduce colours for even smaller files."],
      ["Video", "Trim, crop and re-encode video in H.264."],
      ["Batches", "Compress many files at once and download them as one ZIP."],
    ],
    formats: ["JPEG", "PNG", "WebP", "MP4"],
    shots: 4,
  },
  "motion-graphics": {
    tagline: "Animated titles, motion graphics and compositing, keyframe by keyframe.",
    about: [
      "Motion Graphics is a compositor for animated titles, graphics and visual effects. Build a composition from layers of solids, shapes, text, footage and nested comps, animate any property with keyframes, and stack effects on top.",
      "The panels, keyframe behaviour and shortcuts follow After Effects, from the Timeline and Effect Controls to the Graph Editor and the Render Queue, so your habits carry straight over.",
    ],
    features: [
      ["Keyframes and Graph Editor", "Linear, Bezier, hold and Easy Ease keys, with value and speed graphs."],
      ["Layers of every kind", "Solids, shapes, text, footage, nested comps, nulls, cameras and lights."],
      ["300+ effects", "Blurs, colour correction, distortion, particles, keying, glows and layer styles."],
      ["Shapes and masks", "Trim paths, repeaters and pen-drawn masks with feather and expansion."],
      ["Expressions", "wiggle, loopOut and the rest, written with the familiar object model."],
      ["Render Queue", "H.264, ProRes, HEVC and WebM video, image sequences, GIF and Lottie."],
    ],
    formats: ["MP4", "MOV", "WebM", "GIF", "PNG", "Lottie"],
    shots: 4,
  },
  "vector-studio": {
    tagline: "Logos, icons and illustration drawn with real Bézier paths.",
    about: [
      "Vector Studio is a vector illustration app in the Illustrator mould. Draw with the Pen, shape paths with Direct Selection, and combine them with exact Pathfinder booleans that never fail.",
      "Gradients, gradient meshes, live blends, repeats and envelope distortion bring artwork to life across as many artboards as a project needs, and SVG, PDF and AI files open and save.",
    ],
    features: [
      ["Pen and Bézier paths", "Real anchors and handles, edited with Direct Selection."],
      ["Pathfinder", "Unite, subtract, intersect and divide shapes with exact booleans."],
      ["Gradients and meshes", "Linear, radial and freeform colour, and gradient meshes."],
      ["Blends and repeats", "Live blends between shapes and radial or grid repeats."],
      ["Multiple artboards", "Lay out a whole set of artwork in one document."],
      ["SVG, PDF and AI", "Open and save the formats design work moves in; export PNG, JPEG and WebP."],
    ],
    formats: ["SVG", "PDF", "AI", "EPS", "PNG", "JPEG", "WebP"],
    shots: 4,
  },
  "interface-studio": {
    tagline: "Screens, components and clickable prototypes for apps and websites.",
    about: [
      "Interface Studio is an interface design app in the Figma mould. Lay out screens in frames, let auto layout space and resize them, and draw with vector tools, text and images on an endless canvas.",
      "Turn repeated pieces into components with variants and properties, keep colours, type and effects in shared styles and variables, link screens into a prototype that plays with transitions, and export what you need as PNG, JPEG, WebP, SVG or PDF.",
    ],
    features: [
      ["Frames and auto layout", "Screens that space, pad and resize their contents for you."],
      ["Components and variants", "Build a piece once and reuse it everywhere, with properties to switch."],
      ["Styles and variables", "Colours, type, effects and modes such as light and dark, kept in one place."],
      ["Clickable prototypes", "Link screens with transitions and play the flow full screen."],
      ["Inspect", "Measurements, colours and code for every layer, ready to build from."],
      ["Opens your files", "Figma .fig files, SVG and images come in; PNG, JPEG, WebP, SVG and PDF go out."],
    ],
    formats: ["FIG", "SVG", "PNG", "JPEG", "WebP", "PDF"],
    shots: 4,
  },
  "idea-board": {
    tagline: "Gather the ideas behind a project in one place you can arrange.",
    about: [
      "Idea Board collects the images, notes, colours and headings that set the direction of a project. Drag pictures in, paste them from anywhere, and the board lays itself out as a tidy grid in the order you choose.",
      "Switch to the canvas to place everything freely, resize it and draw around it, then present the board one idea at a time. Boards are kept in this browser; nothing is uploaded.",
    ],
    features: [
      ["Grid and canvas", "A masonry grid in three densities, or an endless canvas to place things freely."],
      ["Images, notes and colours", "Drop or paste pictures, write notes on coloured paper, and keep swatches with their hex and RGB."],
      ["Sections", "Headings split a board into groups across the full width."],
      ["Draw", "Sketch arrows and marks over the canvas in six inks."],
      ["Star and search", "Star the best ideas, show only those, or search a board by its words and colours."],
      ["Present", "Show the board full screen, one idea at a time."],
    ],
    formats: ["JPEG", "PNG", "WebP", "GIF", "SVG"],
    shots: 4,
  },
  "frame-grabber": {
    tagline: "The exact frame you want, out of any video, at full quality.",
    about: [
      "Frame Grabber opens a video and lets you move through it one frame at a time, on a scrubber made of the video's own filmstrip, then save the frame on screen as a still image at its full resolution.",
      "A burst capture takes a run of frames from the playhead so you can pick the sharpest one. Everything happens on this device; the video is never uploaded.",
    ],
    features: [
      ["Frame by frame", "Step forward and back one frame at a time with the arrow keys."],
      ["Filmstrip scrubber", "The whole video as thumbnails, with marks where you captured."],
      ["Burst capture", "A run of frames at the spacing you choose, to find the sharpest."],
      ["Your format", "Lossless PNG, or slide the quality down for a small JPEG or WebP. Transparency kept."],
      ["Full or scaled", "Keep the video's resolution or save at half or a quarter."],
      ["Save all", "Download every captured frame as one ZIP, or copy one to paste."],
    ],
    formats: ["MP4", "MOV", "WebM", "PNG", "JPEG", "WebP"],
    shots: 4,
  },
  "ai-upscaler": {
    tagline: "Bigger pictures, with detail that wasn't there before.",
    about: [
      "AI Upscaler enlarges a picture 2× to 16× with Real-ESRGAN, a neural network trained on photographs. Rather than stretching pixels, it draws in fine edges and texture, then checks its work against the original so fabric, grain and patterns stay true instead of turning into invented stripes.",
      "The model runs in this browser, on the graphics card where the browser allows it, and the result appears tile by tile over the original. Drag the divider to compare, zoom in to the pixels, then save. Nothing is uploaded.",
    ],
    features: [
      ["Creative", "An image-generating AI (SD-Turbo) redraws the enlarged picture, inventing crisp detail: set Creativity, Similarity, Detail contrast and a Realistic or Artistic style. Powered by Stability AI."],
      ["Ultra", "The large Real-ESRGAN model: razor-clean edges and smooth surfaces, like commercial AI upscalers."],
      ["2× up to 16×", "8× and 16× run the model twice, within what this browser can hold."],
      ["Before and after", "A split view you can drag, zoomed out or down to single pixels."],
      ["Fast", "Half-precision WebGPU on the graphics card: Balanced takes a 2000-pixel photo to 8000 in about five seconds."],
      ["Four looks", "Creative, Ultra, Balanced, or Texture for fabric and fine patterns; AI strength blends live."],
      ["Your format", "Lossless PNG, or slide the quality down for a small JPEG or WebP. Transparency kept."],
    ],
    formats: ["JPEG", "PNG", "WebP", "AVIF", "GIF", "BMP"],
    shots: 4,
  },
  "font-finder": {
    tagline: "Which font is that? Find out from a picture.",
    about: [
      "Font Finder reads the lettering in a photo, screenshot, logo or poster, then draws the same words in over a thousand open typefaces and compares them with the picture, letter shape by letter shape. The closest matches come first.",
      "Pick a word or draw a box around any lettering, preview the matches with your own text, and copy the CSS. The picture never leaves this device.",
    ],
    features: [
      ["Reads the lettering", "Words are found and outlined so you can pick the ones to match."],
      ["Shape by shape", "Each typeface is drawn with your words and compared with the picture."],
      ["Over a thousand fonts", "Sans, serif, display, script and monospace, all free to use."],
      ["Weight and width", "Bold and condensed faces are told apart from regular ones."],
      ["Preview", "See every match with your own text, at any size."],
      ["Copy CSS", "Take the font-family and weight straight into a design."],
    ],
    formats: ["PNG", "JPEG", "WebP", "Screenshots"],
    shots: 4,
  },
  "video-links": {
    tagline: "Everything about a video, from its link.",
    about: [
      "Video Links reads a link from YouTube, Vimeo, Dailymotion or SoundCloud and shows the video's title and channel beside a player with loop, speed and frame-step controls. It copies the link in any form, builds embed code, saves and crops every thumbnail, and keeps timestamped notes.",
      "Batch reads many links at once, Frames picks stills and contact sheets from a video file on your device, and the Library keeps every video and note, with search, pins, tags and export. Nothing is uploaded.",
    ],
    features: [
      ["Link in any form", "Plain, short, Markdown, HTML, BBCode, Slack, email and citation, with a QR code and tracking stripped."],
      ["Embed builder", "Size, autoplay, loop, controls, start and end, privacy mode, with a live preview."],
      ["Thumbnails", "Every size, cropped to any shape, previewed in a feed, with the picture's main colours."],
      ["Loop, speed and notes", "Repeat a section, slow it down, step by frame, and write notes tied to moments."],
      ["Batch", "Paste a list and get titles, links and thumbnails as a table, CSV, JSON or a ZIP."],
      ["Frames and Library", "Contact sheets from a video file, and a searchable library with tags and export."],
    ],
    formats: ["Video links", "JPEG", "PNG", "WebP"],
    shots: 4,
  },
  "file-converter": {
    tagline: "Any picture, sound or video, in the format you need.",
    about: [
      "File Converter turns pictures, sound and video into other formats, many files at once and all of mixed kinds. Choose what each kind should become, set the quality and size, and convert.",
      "Everything is decoded and encoded in this browser with its own media engines, so files never leave the device. Formats this browser can't write are marked rather than failing later.",
    ],
    features: [
      ["Pictures", "PNG, JPEG, WebP, AVIF, GIF, TIFF, BMP and ICO, resized if you like."],
      ["Sound", "MP3, M4A, WAV, FLAC and OGG, at the quality you choose."],
      ["Video", "MP4, WebM, MOV and MKV, at the original size or smaller."],
      ["Video to GIF", "Animated GIFs at the width and frame rate you pick."],
      ["Sound from video", "Save just the soundtrack of any video."],
      ["Batches", "Convert many files at once and save them as one ZIP."],
    ],
    formats: ["PNG", "JPEG", "WebP", "AVIF", "TIFF", "MP3", "WAV", "MP4", "WebM", "GIF"],
    shots: 4,
  },
  "design-guide": {
    tagline: "Design, explained plainly, one lesson at a time.",
    about: [
      "Design Guide is a handbook of 78 short, practical lessons: the fundamentals of print and layout, photo editing from layers to compositing, motion design, interface design, colour and photography.",
      "Many lessons come with a video that starts at the right moment, and each points to the Rédiger app to practise in. Progress is kept on this device.",
    ],
    features: [
      ["78 lessons", "From file formats and print to advanced compositing."],
      ["Videos", "64 lessons play a video from the moment that matters."],
      ["Practise in the apps", "Each lesson opens the Rédiger app for the job."],
      ["Search", "Find any technique across every lesson."],
      ["Progress", "Mark lessons as read and see how far you've come."],
      ["Keyboard", "Move between lessons with the arrow keys."],
    ],
    formats: ["Lessons", "Videos"],
    shots: 4,
  },
  "colour-studio": {
    tagline: "Colour theory you can see, test and export.",
    about: [
      "Colour Studio is a workspace for choosing colour well. Pick from a live wheel, build harmonies, tints, shades and tones, and mix colours the way paint mixes.",
      "Check text and background pairs against WCAG contrast rules, build Tailwind-style scales, and export a finished palette as CSS, SCSS, Tailwind, JSON or Figma tokens.",
    ],
    features: [
      ["Live colour wheel", "Pick a base colour and see its harmonies update instantly."],
      ["Harmonies", "Complementary, split, analogous, triadic, tetradic and square."],
      ["Mixer", "Combine colours in measured amounts to find the one in between."],
      ["Contrast checker", "WCAG ratios for every pairing, with pass and fail at a glance."],
      ["Scales", "Even 50 to 950 tonal ramps for design systems."],
      ["Palette export", "CSS, SCSS, Tailwind, JSON or Figma tokens, ready to paste."],
    ],
    formats: ["CSS", "SCSS", "Tailwind", "JSON", "Figma tokens"],
    shots: 6,
  },
};
