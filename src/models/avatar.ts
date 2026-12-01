/**
 * How the reader's avatar looks. Chosen per browser and kept in localStorage -
 * it belongs to whoever is walking around, owner or visitor, not to the library.
 */

export const HAIR_STYLES = ['short', 'long', 'bun', 'afro', 'braids'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

export interface AvatarLook {
  /** CSS colours, `#rrggbb`. */
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  top: string;
  bottom: string;
}
