import image from "@phosphor-icons/core/assets/regular/image.svg?raw";
import upload from "@phosphor-icons/core/assets/regular/upload-simple.svg?raw";
import download from "@phosphor-icons/core/assets/regular/download-simple.svg?raw";
import swap from "@phosphor-icons/core/assets/regular/arrows-clockwise.svg?raw";
import check from "@phosphor-icons/core/assets/regular/check.svg?raw";
import sparkle from "@phosphor-icons/core/assets/fill/sparkle-fill.svg?raw";
import stop from "@phosphor-icons/core/assets/fill/stop-fill.svg?raw";
import zoomIn from "@phosphor-icons/core/assets/regular/magnifying-glass-plus.svg?raw";
import zoomOut from "@phosphor-icons/core/assets/regular/magnifying-glass-minus.svg?raw";
import fit from "@phosphor-icons/core/assets/regular/frame-corners.svg?raw";
import cpu from "@phosphor-icons/core/assets/regular/cpu.svg?raw";
import gpu from "@phosphor-icons/core/assets/regular/lightning.svg?raw";
import warning from "@phosphor-icons/core/assets/regular/warning.svg?raw";
import copy from "@phosphor-icons/core/assets/regular/copy.svg?raw";
import split from "@phosphor-icons/core/assets/regular/arrows-left-right.svg?raw";
import question from "@phosphor-icons/core/assets/regular/question.svg?raw";
import close from "@phosphor-icons/core/assets/regular/x.svg?raw";

const raw = { image, upload, download, swap, check, sparkle, stop, zoomIn, zoomOut, fit, cpu, gpu, warning, copy, split, question, close };
export type IconName = keyof typeof raw;

/** An icon as inline SVG that takes the text colour and the font size. */
export const icon = (n: IconName) => raw[n].replace("<svg ", '<svg class="i" aria-hidden="true" ');
