import fImage from "@phosphor-icons/core/assets/regular/file-image.svg?raw";
import fAudio from "@phosphor-icons/core/assets/regular/file-audio.svg?raw";
import fVideo from "@phosphor-icons/core/assets/regular/file-video.svg?raw";
import image from "@phosphor-icons/core/assets/regular/image.svg?raw";
import sound from "@phosphor-icons/core/assets/regular/music-notes.svg?raw";
import film from "@phosphor-icons/core/assets/regular/film-strip.svg?raw";
import arrow from "@phosphor-icons/core/assets/regular/arrow-right.svg?raw";
import download from "@phosphor-icons/core/assets/regular/download-simple.svg?raw";
import close from "@phosphor-icons/core/assets/regular/x.svg?raw";
import plus from "@phosphor-icons/core/assets/regular/plus.svg?raw";
import zip from "@phosphor-icons/core/assets/regular/file-zip.svg?raw";
import check from "@phosphor-icons/core/assets/regular/check.svg?raw";
import warning from "@phosphor-icons/core/assets/regular/warning.svg?raw";
import swap from "@phosphor-icons/core/assets/regular/swap.svg?raw";
import stop from "@phosphor-icons/core/assets/regular/stop.svg?raw";

const raw = { fImage, fAudio, fVideo, image, sound, film, arrow, download, close, plus, zip, check, warning, swap, stop };
export type IconName = keyof typeof raw;

/** An icon as inline SVG that takes the text colour and the font size. */
export const icon = (n: IconName) => raw[n].replace("<svg ", '<svg class="i" aria-hidden="true" ');
