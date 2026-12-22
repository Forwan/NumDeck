import type { CSSProperties } from "react";

export interface ObsIconProps {
  size?: number | string;
  style?: CSSProperties;
  className?: string;
  strokeWidth?: number;
}

const OBS_OUTER_RING =
  "M12 24C5.383 24 0 18.617 0 12S5.383 0 12 0s12 5.383 12 12S18.617 24 12 24z M12 1.25C6.07 1.25 1.25 6.07 1.25 12C1.25 17.93 6.07 22.75 12 22.75S22.75 17.93 22.75 12C22.75 6.07 17.93 1.25 12 1.25z";

const OBS_SWIRL =
  "M6.182 5.99c.352-1.698 1.503-3.229 3.05-3.996-.269.273-.595.483-.844.78-1.02 1.1-1.48 2.692-1.199 4.156.355 2.235 2.455 4.06 4.732 4.028 1.765.079 3.485-.937 4.348-2.468 1.848.063 3.645 1.017 4.7 2.548.54.799.962 1.736.991 2.711-.342-1.295-1.202-2.446-2.375-3.095-1.135-.639-2.529-.802-3.772-.425-1.56.448-2.849 1.723-3.293 3.293-.377 1.25-.216 2.628.377 3.772-.825 1.429-2.315 2.449-3.932 2.756-1.244.261-2.551.059-3.709-.464 1.036.302 2.161.355 3.191-.011 1.381-.457 2.522-1.567 3.024-2.935.556-1.49.345-3.261-.591-4.54-.7-1.007-1.803-1.717-3.002-1.969-.38-.068-.764-.098-1.148-.134-.611-1.231-.834-2.66-.528-3.996z";

const OBS_SOLID_DISC =
  "M12 0C5.383 0 0 5.383 0 12s5.383 12 12 12 12-5.383 12-12S18.617 0 12 0z";

/**
 * Crisp official-style OBS Studio emblem (ring + 3-blade swirl).
 * Adapts to `currentColor` for Dark OLED mode, Light Liquid Glass mode, and button accents.
 */
export function ObsIcon({ size = 24, style, className = "" }: ObsIconProps) {
  return (
    <svg
      role="img"
      aria-label="OBS Studio"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      style={style}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <g transform="translate(1 1) scale(0.9167)">
        <path fill="currentColor" d={`${OBS_OUTER_RING} ${OBS_SWIRL}`} />
      </g>
    </svg>
  );
}

/**
 * Filled-disc badge variant of the OBS Studio emblem (swirl cut out with evenodd fill).
 */
export function ObsSolidIcon({ size = 24, style, className = "" }: ObsIconProps) {
  return (
    <svg
      role="img"
      aria-label="OBS Studio Solid"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      style={style}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <g transform="translate(1 1) scale(0.9167)">
        <path
          fill="currentColor"
          fillRule="evenodd"
          clipRule="evenodd"
          d={`${OBS_SOLID_DISC} ${OBS_SWIRL}`}
        />
      </g>
    </svg>
  );
}
