import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { AddBookDialog, BookInfoPanel } from '@/components/books';
import {
  AvatarPanel,
  CanvasErrorBoundary,
  HelpPanel,
  LibraryHud,
  ListModeLibrary,
  LocalBackupPanel,
  MovementPad,
  OwnerSignIn,
  ReadingStats,
  ShelvesPanel,
  type HudTab,
} from '@/components/library';
import { SuggestionsPanel } from '@/components/suggestions';
import { ErrorNote, LoadingVeil } from '@/components/ui';
import {
  useIsCoarsePointer,
  useLibraryBootstrap,
  useReducedMotion,
  useSignInHash,
  useSky,
} from '@/hooks';
import { useAvatarStore } from '@/stores/avatarStore';
import { useShelfStore } from '@/stores/shelfStore';
import { selectCanEdit, useAuthStore } from '@/stores/authStore';
import { selectHasLocalBooks, useMigrationStore } from '@/stores/migrationStore';
import { createMoveIntent, LibraryCanvas, LibraryScene } from '@/three';
import { selectShelvedBooks, useLibraryStore } from '@/stores/libraryStore';
import { useSuggestionStore } from '@/stores/suggestionStore';
import { useUiStore } from '@/stores/uiStore';
import { isWebGLAvailable } from '@/utils/webgl';

/** How long the "shelved" confirmation stays up. */
const TOAST_MS = 3500;

/**
 * How long the touch controls explain themselves for. The desktop hint can sit
 * there indefinitely because it disappears the moment you click; a touch reader
 * is already dragging, so a permanent banner would only cover the room.
 */
const TOUCH_HINT_MS = 9000;

const TOUCH_HINT = 'Joystick to walk · drag to look · tap a book to open it';

/**
 * Shown until the reader clicks the room and the browser hands over the mouse.
 * Short, because the keys themselves are on screen in the corner now.
 */
const POINTER_HINT = (
  <>
    Click the room, then move the mouse to look around&nbsp;·{' '}
    <kbd className="text-parchment">Esc</kbd> to release the cursor
  </>
);

export const App = () => {
  const loadState = useLibraryBootstrap();
  const coarsePointer = useIsCoarsePointer();
  const reducedMotion = useReducedMotion();
  // Probed once: the answer cannot change for the life of the document.
  const [webglOk] = useState(isWebGLAvailable);
  const [canvasFailed, setCanvasFailed] = useState(false);
  const [lockRefused, setLockRefused] = useState(false);
  const [touchHintVisible, setTouchHintVisible] = useState(true);

  const canEdit = useAuthStore(selectCanEdit);
  const signedIn = useAuthStore((state) => state.session !== undefined);
  const restoreSession = useAuthStore((state) => state.restore);
  const endSession = useAuthStore((state) => state.signOut);

  const hasLocalBooks = useMigrationStore(selectHasLocalBooks);
  const scanLocalBooks = useMigrationStore((state) => state.scan);

  const books = useLibraryStore((state) => state.books);
  const libraryError = useLibraryStore((state) => state.error);
  const clearLibraryError = useLibraryStore((state) => state.clearError);
  const justAddedId = useLibraryStore((state) => state.justAddedId);
  const clearJustAdded = useLibraryStore((state) => state.clearJustAdded);
  const suggestionCount = useSuggestionStore((state) => state.suggestions.length);
  const suggestionToken = useSuggestionStore((state) => state.submittedCount);

  const overlay = useUiStore((state) => state.overlay);
  const selectedBookId = useUiStore((state) => state.selectedBookId);
  const viewMode = useUiStore((state) => state.viewMode);
  const pointerLocked = useUiStore((state) => state.pointerLocked);
  const kneeling = useUiStore((state) => state.kneeling);
  const toggleKneeling = useUiStore((state) => state.toggleKneeling);
  const cameraMode = useUiStore((state) => state.cameraMode);
  const toggleCameraMode = useUiStore((state) => state.toggleCameraMode);
  const shelves = useShelfStore((state) => state.shelves);
  const avatarLook = useAvatarStore((state) => state.look);
  const sky = useSky();
  /** The on-screen joystick or keys, read by the camera every frame. */
  const moveIntent = useRef(createMoveIntent());
  const openOverlay = useUiStore((state) => state.openOverlay);
  const closeOverlay = useUiStore((state) => state.closeOverlay);
  const selectBook = useUiStore((state) => state.selectBook);
  const hoverBook = useUiStore((state) => state.hoverBook);
  const setViewMode = useUiStore((state) => state.setViewMode);
  const setPointerLocked = useUiStore((state) => state.setPointerLocked);

  // selectShelvedBooks derives a new array; useShallow keeps the reference stable.
  const shelvedBooks = useLibraryStore(useShallow(selectShelvedBooks));
  const selectedBook = useMemo(
    () => books.find((book) => book.id === selectedBookId),
    [books, selectedBookId],
  );

  // The 3D room is an enhancement. A browser without WebGL, or a canvas that
  // has already failed, gets the list instead (spec section 16).
  const canUse3D = webglOk && !canvasFailed;
  const effectiveMode = canUse3D ? viewMode : 'list';
  const overlayOpen = overlay !== 'none';

  // Pointer lock is the one thing about the room that cannot work on a
  // touchscreen, so touch gets its own camera rather than its own fallback.
  const navigation = coarsePointer ? 'touch' : 'pointer-lock';

  /**
   * Which tab the touch shell lights up.
   *
   * Derived from the overlay rather than stored beside it. Two places that both
   * claim to know where the reader is will disagree eventually - closing the
   * suggestions panel with Escape, say, would leave its tab lit with nothing
   * open. Suggestions and Reading ARE the destinations; the rest of the
   * overlays are things that opened on top of the library.
   */
  const activeTab: HudTab =
    overlay === 'suggestions' ? 'ideas' : overlay === 'stats' ? 'reading' : 'library';

  const selectTab = useCallback(
    (tab: HudTab) => {
      if (tab === 'ideas') openOverlay('suggestions');
      else if (tab === 'reading') openOverlay('stats');
      else closeOverlay();
    },
    [closeOverlay, openOverlay],
  );

  const toggleViewMode = useCallback(
    () => setViewMode(viewMode === 'explore' ? 'list' : 'explore'),
    [setViewMode, viewMode],
  );

  // Once per visit, not once per trip into the room: having read it, the
  // reader does not need it again, and the help panel is there if they do.
  useEffect(() => {
    if (navigation !== 'touch' || effectiveMode !== 'explore' || !touchHintVisible) return;
    const timer = setTimeout(() => setTouchHintVisible(false), TOUCH_HINT_MS);
    return () => clearTimeout(timer);
  }, [navigation, effectiveMode, touchHintVisible]);

  // A stored session survives a reload, so look for one before deciding
  // whether to offer the controls that change the library.
  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  // Look for books this browser is still holding, but only once the owner is
  // signed in: a visitor's own localStorage is none of this library's business,
  // and nothing could be written anyway.
  useEffect(() => {
    if (signedIn) void scanLocalBooks();
  }, [signedIn, scanLocalBooks]);

  // The owner's unadvertised way in. Nothing on screen points at it.
  const requestSignIn = useCallback(() => openOverlay('sign-in'), [openOverlay]);
  useSignInHash(requestSignIn);

  useEffect(() => {
    if (!lockRefused) return;
    const timer = setTimeout(() => setLockRefused(false), TOAST_MS);
    return () => clearTimeout(timer);
  }, [lockRefused]);

  // The new book keeps its entry animation; the confirmation does not linger.
  useEffect(() => {
    if (!justAddedId) return;
    const timer = setTimeout(clearJustAdded, TOAST_MS);
    return () => clearTimeout(timer);
  }, [justAddedId, clearJustAdded]);

  if (loadState === 'idle' || loadState === 'loading') {
    return <LoadingVeil />;
  }

  return (
    <main className="relative h-full w-full overflow-hidden bg-ink-900">
      {effectiveMode === 'explore' ? (
        <CanvasErrorBoundary onError={() => setCanvasFailed(true)}>
          <LibraryCanvas lowPower={coarsePointer} paused={coarsePointer && activeTab !== 'library'}>
            <LibraryScene
              books={books}
              shelves={shelves}
              sky={sky}
              cameraMode={cameraMode}
              avatarLook={avatarLook}
              moveIntent={moveIntent}
              onToggleCamera={toggleCameraMode}
              lowPower={coarsePointer}
              selectedBookId={selectedBookId}
              justAddedId={justAddedId}
              suggestionCount={suggestionCount}
              suggestionToken={suggestionToken}
              controlsEnabled={!overlayOpen}
              navigation={navigation}
              kneeling={kneeling}
              onToggleKneel={toggleKneeling}
              reducedMotion={reducedMotion}
              onSelectBook={selectBook}
              onHoverBook={hoverBook}
              onOpenSuggestions={() => openOverlay('suggestions')}
              onLockChange={setPointerLocked}
              onLockError={() => setLockRefused(true)}
            />
          </LibraryCanvas>
        </CanvasErrorBoundary>
      ) : (
        <ListModeLibrary
          books={books}
          shelves={shelves}
          onSelectBook={selectBook}
          onManageShelves={canEdit ? () => openOverlay('shelves') : undefined}
        />
      )}

      <LibraryHud
        bookCount={shelvedBooks.length}
        suggestionCount={suggestionCount}
        viewMode={effectiveMode}
        pointerLocked={pointerLocked}
        canUse3D={canUse3D}
        compact={coarsePointer}
        canEdit={canEdit}
        signedIn={signedIn}
        onSignOut={() => void endSession()}
        activeTab={activeTab}
        onSelectTab={selectTab}
        onOpenAvatar={() => openOverlay('avatar')}
        hint={
          effectiveMode !== 'explore'
            ? undefined
            : navigation === 'touch'
              ? touchHintVisible
                ? TOUCH_HINT
                : undefined
              : pointerLocked
                ? undefined
                : POINTER_HINT
        }
        notice={
          lockRefused
            ? 'The browser would not hand over the mouse. Click again in a moment.'
            : justAddedId
              ? 'Added. It is in the library now.'
              : undefined
        }
        onAddBook={() => openOverlay('add-book')}
        onOpenSuggestions={() => openOverlay('suggestions')}
        onOpenStats={() => openOverlay('stats')}
        onOpenHelp={() => openOverlay('help')}
        onToggleViewMode={toggleViewMode}
      />

      {effectiveMode === 'explore' && (
        <MovementPad
          intent={moveIntent}
          variant={navigation === 'touch' ? 'touch' : 'keys'}
          hidden={overlayOpen || activeTab !== 'library'}
          actions={[
            {
              code: 'KeyC',
              keyLabel: 'C',
              caption: 'Kneel',
              active: kneeling,
              onPress: toggleKneeling,
            },
            {
              code: 'KeyV',
              keyLabel: 'V',
              caption: 'Camera',
              active: cameraMode === 'third',
              onPress: toggleCameraMode,
            },
          ]}
        />
      )}

      {hasLocalBooks && overlay === 'none' && (
        <div className="pointer-events-auto fixed inset-x-3 bottom-20 z-40 flex justify-center sm:bottom-6">
          <button
            type="button"
            onClick={() => openOverlay('local-backup')}
            className="rounded-full border border-brass/50 bg-ink-800/95 px-4 py-2 text-sm text-parchment shadow-lg shadow-black/40 backdrop-blur-sm hover:border-brass"
          >
            This browser is holding books the library does not have. Move them?
          </button>
        </div>
      )}

      {loadState === 'error' && libraryError && (
        <div className="pointer-events-auto fixed inset-x-3 bottom-3 z-40 sm:inset-x-auto sm:right-5 sm:w-96">
          <ErrorNote message={libraryError.message} onRetry={clearLibraryError} />
        </div>
      )}

      {overlay === 'add-book' && <AddBookDialog onClose={closeOverlay} />}
      {/* On touch these are tabs, so they render as screens with the bar still
          showing. `Panel` treats `screen` as an ordinary modal on a pointer. */}
      {overlay === 'suggestions' && <SuggestionsPanel placement="screen" onClose={closeOverlay} />}
      {overlay === 'stats' && (
        <ReadingStats books={books} placement="screen" onClose={closeOverlay} />
      )}
      {overlay === 'help' && <HelpPanel navigation={navigation} onClose={closeOverlay} />}
      {overlay === 'sign-in' && <OwnerSignIn onClose={closeOverlay} />}
      {overlay === 'local-backup' && <LocalBackupPanel onClose={closeOverlay} />}
      {overlay === 'shelves' && <ShelvesPanel onClose={closeOverlay} />}
      {overlay === 'avatar' && <AvatarPanel onClose={closeOverlay} />}
      {overlay === 'book-info' && selectedBook && (
        <BookInfoPanel book={selectedBook} onClose={closeOverlay} />
      )}
    </main>
  );
};
