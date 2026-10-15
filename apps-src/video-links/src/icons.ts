import link from "@phosphor-icons/core/assets/regular/link-simple.svg?raw";
import paste from "@phosphor-icons/core/assets/regular/clipboard-text.svg?raw";
import copy from "@phosphor-icons/core/assets/regular/copy.svg?raw";
import download from "@phosphor-icons/core/assets/regular/download-simple.svg?raw";
import zip from "@phosphor-icons/core/assets/regular/file-zip.svg?raw";
import open from "@phosphor-icons/core/assets/regular/arrow-square-out.svg?raw";
import code from "@phosphor-icons/core/assets/regular/code.svg?raw";
import timer from "@phosphor-icons/core/assets/regular/timer.svg?raw";
import history from "@phosphor-icons/core/assets/regular/clock-counter-clockwise.svg?raw";
import trash from "@phosphor-icons/core/assets/regular/trash.svg?raw";
import close from "@phosphor-icons/core/assets/regular/x.svg?raw";
import check from "@phosphor-icons/core/assets/regular/check.svg?raw";
import image from "@phosphor-icons/core/assets/regular/image-square.svg?raw";
import text from "@phosphor-icons/core/assets/regular/text-aa.svg?raw";
import play from "@phosphor-icons/core/assets/fill/play-fill.svg?raw";
import upload from "@phosphor-icons/core/assets/regular/upload-simple.svg?raw";
import left from "@phosphor-icons/core/assets/regular/caret-left.svg?raw";
import right from "@phosphor-icons/core/assets/regular/caret-right.svg?raw";
import film from "@phosphor-icons/core/assets/regular/film-strip.svg?raw";
import skipBack from "@phosphor-icons/core/assets/regular/skip-back.svg?raw";
import skipForward from "@phosphor-icons/core/assets/regular/skip-forward.svg?raw";
import pin from "@phosphor-icons/core/assets/regular/push-pin.svg?raw";
import tag from "@phosphor-icons/core/assets/regular/tag.svg?raw";
import qr from "@phosphor-icons/core/assets/regular/qr-code.svg?raw";
import help from "@phosphor-icons/core/assets/regular/question.svg?raw";
import search from "@phosphor-icons/core/assets/regular/magnifying-glass.svg?raw";
import arrow from "@phosphor-icons/core/assets/regular/arrow-right.svg?raw";

const raw = { link, paste, copy, download, zip, open, code, timer, history, trash, close, check, image, text, play, arrow, pin, tag, qr, help, search, upload, left, right, film, "skip-back": skipBack, "skip-forward": skipForward };
export type IconName = keyof typeof raw;

/** An icon as inline SVG that takes the text colour and the font size. */
export const icon = (n: IconName) => raw[n].replace("<svg ", '<svg class="i" aria-hidden="true" ');
