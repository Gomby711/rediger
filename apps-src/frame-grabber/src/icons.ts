import camera from "@phosphor-icons/core/assets/regular/camera.svg?raw";
import film from "@phosphor-icons/core/assets/regular/film-strip.svg?raw";
import toStart from "@phosphor-icons/core/assets/fill/skip-back-fill.svg?raw";
import toEnd from "@phosphor-icons/core/assets/fill/skip-forward-fill.svg?raw";
import prev from "@phosphor-icons/core/assets/bold/caret-left-bold.svg?raw";
import next from "@phosphor-icons/core/assets/bold/caret-right-bold.svg?raw";
import play from "@phosphor-icons/core/assets/fill/play-fill.svg?raw";
import pause from "@phosphor-icons/core/assets/fill/pause-fill.svg?raw";
import sound from "@phosphor-icons/core/assets/regular/speaker-high.svg?raw";
import mute from "@phosphor-icons/core/assets/regular/speaker-x.svg?raw";
import swap from "@phosphor-icons/core/assets/regular/arrows-clockwise.svg?raw";
import burst from "@phosphor-icons/core/assets/regular/stack.svg?raw";
import download from "@phosphor-icons/core/assets/regular/download-simple.svg?raw";
import copy from "@phosphor-icons/core/assets/regular/copy.svg?raw";
import trash from "@phosphor-icons/core/assets/regular/trash.svg?raw";
import close from "@phosphor-icons/core/assets/regular/x.svg?raw";
import left from "@phosphor-icons/core/assets/regular/arrow-left.svg?raw";
import right from "@phosphor-icons/core/assets/regular/arrow-right.svg?raw";
import expand from "@phosphor-icons/core/assets/regular/corners-out.svg?raw";
import upload from "@phosphor-icons/core/assets/regular/upload-simple.svg?raw";
import zip from "@phosphor-icons/core/assets/regular/file-zip.svg?raw";
import check from "@phosphor-icons/core/assets/regular/check.svg?raw";
import seek from "@phosphor-icons/core/assets/regular/clock.svg?raw";
import caret from "@phosphor-icons/core/assets/regular/caret-down.svg?raw";

const raw = { camera, film, toStart, toEnd, prev, next, play, pause, sound, mute, swap, burst, download, copy, trash, close, left, right, expand, upload, zip, check, seek, caret };
export type IconName = keyof typeof raw;

/** An icon as inline SVG that takes the text colour and the font size. */
export const icon = (n: IconName) => raw[n].replace("<svg ", '<svg class="i" aria-hidden="true" ');
