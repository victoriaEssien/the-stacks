import { create } from 'zustand';

/** Which 2D overlay, if any, sits on top of the 3D scene. */
export type Overlay =
  | 'none'
  | 'add-book'
  | 'book-info'
  | 'suggestions'
  | 'stats'
  | 'help'
  | 'sign-in'
  | 'local-backup'
  | 'shelves'
  | 'avatar';

/** `explore` = pointer-locked first person. `list` = accessible 2D browsing. */
export type ViewMode = 'explore' | 'list';

/**
 * Whose eyes the room is seen through. `first` is the reader's own; `third`
 * hangs back behind their avatar, the way games do.
 */
export type CameraMode = 'first' | 'third';

const CAMERA_MODE_KEY = 'the-stacks:camera-mode';

/** Remembered per browser: the reader who likes the avatar should not have to ask twice. */
const storedCameraMode = (): CameraMode => {
  try {
    return globalThis.localStorage?.getItem(CAMERA_MODE_KEY) === 'third' ? 'third' : 'first';
  } catch {
    return 'first';
  }
};

interface UiState {
  overlay: Overlay;
  selectedBookId?: string;
  hoveredBookId?: string;
  viewMode: ViewMode;
  /** True while the 3D canvas owns the pointer. */
  pointerLocked: boolean;
  /** Down at the lower shelves rather than standing. */
  kneeling: boolean;
  cameraMode: CameraMode;

  openOverlay: (overlay: Overlay) => void;
  closeOverlay: () => void;
  selectBook: (id: string | undefined) => void;
  hoverBook: (id: string | undefined) => void;
  setViewMode: (mode: ViewMode) => void;
  setPointerLocked: (locked: boolean) => void;
  toggleKneeling: () => void;
  toggleCameraMode: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  overlay: 'none',
  viewMode: 'explore',
  pointerLocked: false,
  kneeling: false,
  cameraMode: storedCameraMode(),

  openOverlay: (overlay) => set({ overlay }),
  closeOverlay: () => set({ overlay: 'none', selectedBookId: undefined }),
  selectBook: (id) => set({ selectedBookId: id, overlay: id ? 'book-info' : 'none' }),
  hoverBook: (id) => set({ hoveredBookId: id }),
  // Coming back to the room puts the reader at the entrance again, and they
  // should arrive on their feet rather than on their knees by the door.
  setViewMode: (viewMode) => set({ viewMode, kneeling: false }),
  setPointerLocked: (pointerLocked) => set({ pointerLocked }),
  toggleKneeling: () => set((state) => ({ kneeling: !state.kneeling })),
  toggleCameraMode: () =>
    set((state) => {
      const cameraMode: CameraMode = state.cameraMode === 'first' ? 'third' : 'first';
      try {
        globalThis.localStorage?.setItem(CAMERA_MODE_KEY, cameraMode);
      } catch {
        // Private mode: the choice lasts the visit, which is fine.
      }
      return { cameraMode };
    }),
}));

/** True when a 2D panel is open - the 3D controls should stand down. */
export const selectOverlayOpen = (state: UiState): boolean => state.overlay !== 'none';
