import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { IconProp } from "@fortawesome/fontawesome-svg-core";

/**
 * Shared Font Awesome icon wrapper.
 * Accepts ["fas", "name"] tuples or "fa-solid fa-name" strings (library lookup).
 */
export function Icon({
  icon,
  className,
  spin,
}: {
  icon: IconProp | string | [string, string];
  className?: string;
  spin?: boolean;
}) {
  return <FontAwesomeIcon icon={icon as IconProp} className={className} spin={spin} />;
}

export default Icon;
