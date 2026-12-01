import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import { ContactShadows } from '@react-three/drei';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import type { AvatarLook, Book, Shelf, SkyState } from '@/models';
import type { CameraMode } from '@/stores/uiStore';
import { skyLook } from '@/utils/daylight';
import {
  booksOnDesk,
  buildSections,
  layOutSections,
  sectionForFace,
} from '@/utils/librarySections';
import { furnishedFaceCount, planLibrary, spawnPose } from '@/utils/roomLayout';
import { shelfDecor } from '@/utils/shelfDecor';
import { DEFAULT_SHELF_CONFIG, shelfSurfaceY } from '@/utils/shelfLayout';
import { lightDirection } from '@/utils/sunPath';
import { BASE_FOV, restingFov } from '@/utils/touchGestures';
import { Avatar } from './avatar/Avatar';
import { createBodyState } from './avatar/body';
import { Book3D } from './Book3D';
import { Bookshelf } from './Bookshelf';
import { createRigState } from './controls/cameraRig';
import type { MoveIntent } from './controls/moveIntent';
import { PlayerControls } from './controls/PlayerControls';
import { TouchControls } from './controls/TouchControls';
import { createTouchNavState, requestWalkTo } from './controls/touchNav';
import { DustMotes } from './DustMotes';
import { FrontDesk } from './hall/FrontDesk';
import { Hall } from './hall/Hall';
import { Outdoors } from './hall/Outdoors';
import { ShelfDecor } from './hall/ShelfDecor';
import { SectionSign, StackRange } from './hall/StackRange';
import { LibraryLighting } from './lighting/LibraryLighting';
import { RoomEnvironment } from './lighting/RoomEnvironment';
import { Chair, Plant, Rug } from './props';
import {
  Armchair,
  BankersLamp,
  Chandelier,
  FloorLamp,
  Globe,
  ReadingTableTop,
  SideTable,
  TABLE_HEIGHT,
  WindowSeat,
} from './props/Furniture';
import { ShelfNote } from './ShelfNote';
import { SkyDome } from './sky/SkyDome';
import { useWindowGlassMaterial } from './sky/useWindowGlassMaterial';

/**
 * How the reader gets around. `pointer-lock` is the desktop walk; `touch` is
 * the same hall driven by drag, tap, pinch and a joystick. `App` picks one from
 * the pointer type - see `useIsCoarsePointer`.
 */
export type NavigationScheme = 'pointer-lock' | 'touch';

export interface LibrarySceneProps {
  /** Every book in the library. The scene decides where each one stands. */
  books: Book[];
  shelves: Shelf[];
  sky: SkyState;
  selectedBookId?: string;
  /** The most recently added book, which gets an entry animation. */
  justAddedId?: string;
  suggestionCount: number;
  /** Bumped when a suggestion is submitted, to post a note into the box. */
  suggestionToken?: number;
  controlsEnabled: boolean;
  navigation?: NavigationScheme;
  cameraMode?: CameraMode;
  avatarLook: AvatarLook;
  /** Walking asked for by the on-screen controls. */
  moveIntent?: RefObject<MoveIntent>;
  /** Down at the lower shelves rather than standing. */
  kneeling?: boolean;
  /** The reader pressed the kneel key. On touch the HUD's button does this instead. */
  onToggleKneel?: () => void;
  /** The reader pressed the camera key. On touch the HUD's button does this instead. */
  onToggleCamera?: () => void;
  reducedMotion?: boolean;
  /** Smaller shadow maps and fewer pixels on a phone. */
  lowPower?: boolean;
  onSelectBook: (bookId: string) => void;
  onHoverBook: (bookId: string | undefined) => void;
  onOpenSuggestions: () => void;
  onLockChange: (locked: boolean) => void;
  onLockError?: () => void;
}

/**
 * Presentational: it takes data and callbacks, and owns no store access. Keeps
 * the 3D layer swappable and testable in isolation.
 *
 * Nothing here is positioned by hand. `buildSections` decides which section
 * each book belongs to, `layOutSections` where on the shelves it stands,
 * `planLibrary` where every range, window and table in the hall goes, and the
 * sky module what the light is doing.
 */
export const LibraryScene = ({
  books,
  shelves,
  sky,
  selectedBookId,
  justAddedId,
  suggestionCount,
  suggestionToken,
  controlsEnabled,
  navigation = 'pointer-lock',
  cameraMode = 'first',
  avatarLook,
  moveIntent,
  kneeling = false,
  onToggleKneel,
  onToggleCamera,
  reducedMotion = false,
  lowPower = false,
  onSelectBook,
  onHoverBook,
  onOpenSuggestions,
  onLockChange,
  onLockError,
}: LibrarySceneProps) => {
  const viewport = useThree((state) => state.size);

  // Written during a gesture or a frame, read on the next: refs, never state.
  const touchNav = useRef(createTouchNavState());
  const body = useRef(createBodyState());
  const rig = useRef(createRigState());

  // Development only: the camera follows the body now, so a script verifying
  // the room in a real browser moves the body, not the camera. Never shipped.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __theStacks?: unknown }).__theStacks = {
      body: body.current,
      rig: rig.current,
    };
  }, []);

  /**
   * Walk to wherever in the hall the reader tapped.
   *
   * On the hall as a whole rather than on the floor alone. `fov` is vertical,
   * so a phone held upright shows a narrow slice of floor starting a couple of
   * metres out - tapping only the floor would leave most of the screen dead.
   * Tapping a bookcase or a wall heads towards it instead, and collision stops
   * the reader at reading distance rather than inside it.
   *
   * Books, the desk and the suggestion box all stop propagation, so tapping one
   * of those opens it and does not also walk into it.
   */
  const handleRoomTap = useCallback(
    (event: ThreeEvent<MouseEvent>) =>
      requestWalkTo(touchNav.current, event.point.x, event.point.z),
    [],
  );

  const sections = useMemo(() => buildSections(books, shelves), [books, shelves]);
  const deskBooks = useMemo(() => booksOnDesk(books), [books]);
  const layout = useMemo(() => layOutSections(sections), [sections]);
  const plan = useMemo(() => planLibrary(furnishedFaceCount(layout.faceCount)), [layout.faceCount]);
  const decor = useMemo(
    () =>
      shelfDecor(
        plan.cases.map((item) => item.caseIndex),
        layout.placements,
      ),
    [plan.cases, layout.placements],
  );
  const booksById = useMemo(() => new Map(books.map((book) => [book.id, book])), [books]);
  const placementsByCase = useMemo(() => {
    const grouped = new Map<number, typeof layout.placements>();
    for (const placement of layout.placements) {
      const list = grouped.get(placement.caseIndex) ?? [];
      list.push(placement);
      grouped.set(placement.caseIndex, list);
    }
    return grouped;
  }, [layout]);

  const look = useMemo(() => skyLook(sky), [sky]);
  const light = useMemo(() => lightDirection(sky), [sky]);
  const glass = useWindowGlassMaterial(sky, reducedMotion);

  // Where to stand is pure geometry, so it lives in the plan: turned towards
  // the first section, further the narrower the screen.
  const aspect = viewport.width / Math.max(1, viewport.height);
  const spawn = spawnPose(plan, navigation === 'touch' ? restingFov(aspect) : BASE_FOV, aspect);

  const readSection = layout.sections.find((item) => item.section.kind === 'read');
  const firstTable = plan.tables[0];

  return (
    <>
      <color attach="background" args={[look.hazeColor]} />

      <SkyDome state={sky} look={look} sunDirection={light} reducedMotion={reducedMotion} />
      <Outdoors look={look} daylight={sky.daylight} />
      <LibraryLighting plan={plan} look={look} lightDirection={light} lowPower={lowPower} />
      <RoomEnvironment />

      <group onClick={navigation === 'touch' ? handleRoomTap : undefined}>
        <Hall plan={plan} glass={glass} />

        {plan.ranges.map((range) => (
          <StackRange
            key={`${range.side}:${range.rangeIndex}`}
            range={range}
            frontTitle={
              range.frontFace === undefined
                ? undefined
                : sectionForFace(layout, range.frontFace)?.section.title
            }
            backTitle={
              range.backFace === undefined
                ? undefined
                : sectionForFace(layout, range.backFace)?.section.title
            }
          />
        ))}

        {plan.faces.map((face) => {
          const placed = sectionForFace(layout, face.faceIndex);
          return placed ? (
            <SectionSign key={face.faceIndex} face={face} title={placed.section.title} />
          ) : null;
        })}

        {plan.cases.map((bookcase) => (
          <Bookshelf
            key={bookcase.caseIndex}
            position={bookcase.position}
            rotation={bookcase.rotation}
          >
            {(placementsByCase.get(bookcase.caseIndex) ?? []).map((placement) => {
              const book = booksById.get(placement.bookId);
              if (!book) return null;
              return (
                <Book3D
                  key={book.id}
                  book={book}
                  placement={placement}
                  isSelected={selectedBookId === book.id}
                  animateIn={justAddedId === book.id}
                  reducedMotion={reducedMotion}
                  onSelect={onSelectBook}
                  onHover={onHoverBook}
                />
              );
            })}

            {/* An empty Read section: a card on its top shelf instead of bare wood. */}
            {readSection &&
              readSection.section.books.length === 0 &&
              bookcase.caseIndex === readSection.firstFace * 2 && (
                <ShelfNote
                  position={[
                    0,
                    shelfSurfaceY(DEFAULT_SHELF_CONFIG.shelvesPerCase - 1, DEFAULT_SHELF_CONFIG) +
                      0.15,
                    0.02,
                  ]}
                  title="Empty shelves"
                  body="Add a book you have finished and it appears right here."
                />
              )}
          </Bookshelf>
        ))}

        <ShelfDecor items={decor} cases={plan.cases} />

        {plan.tables.map((table, index) => (
          <group key={index}>
            <ReadingTableTop position={table.position} rotation={table.rotation} />
            {table.lamps.map((lamp, lampIndex) => (
              <BankersLamp
                key={lampIndex}
                position={[table.position[0] + lamp[0], TABLE_HEIGHT, table.position[2] + lamp[2]]}
                rotation={[0, lampIndex === 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
              />
            ))}
            {table.chairs.map((chair, chairIndex) => (
              <Chair key={chairIndex} position={chair.position} rotation={chair.rotation} />
            ))}
          </group>
        ))}

        {plan.chandeliers.map((position, index) => (
          <Chandelier key={index} position={position} ceiling={plan.room.height} />
        ))}

        <FrontDesk
          position={plan.desk.position}
          rotation={plan.desk.rotation}
          books={deskBooks}
          suggestionCount={suggestionCount}
          suggestionToken={suggestionToken}
          lampIntensity={look.lampIntensity}
          reducedMotion={reducedMotion}
          onSelectBook={onSelectBook}
          onOpenSuggestions={onOpenSuggestions}
        />
        <Chair position={plan.deskChair.position} rotation={plan.deskChair.rotation} />

        <Rug position={plan.nook.rug.position} radius={plan.nook.rug.radius} />
        {plan.nook.armchairs.map((chair, index) => (
          <Armchair key={index} position={chair.position} rotation={chair.rotation} />
        ))}
        <SideTable position={plan.nook.sideTable.position} />
        <FloorLamp position={plan.nook.floorLamp.position} />

        <WindowSeat position={plan.windowSeat.position} />
        <Globe position={plan.globe.position} rotation={plan.globe.rotation} />

        {plan.plants.map((plant, index) => (
          <Plant
            key={index}
            position={plant.position}
            rotation={plant.rotation}
            seed={`plant-${index}`}
            scale={index < 2 ? 1.1 : 0.9}
          />
        ))}

        {/* Dust, hanging in the lamplight over the first table. */}
        {firstTable && (
          <DustMotes
            position={[firstTable.position[0], 1.8, firstTable.position[2]]}
            size={[3.4, 2.6, 3.2]}
            reducedMotion={reducedMotion}
          />
        )}
      </group>

      {/* Grounds the furniture. Baked once - nothing in here walks about. */}
      <ContactShadows
        key={plan.room.depth}
        position={[0, 0.012, 0]}
        scale={Math.max(plan.room.width, plan.room.depth) * 1.05}
        resolution={1024}
        frames={1}
        blur={2.2}
        opacity={0.5}
        far={2.2}
        color="#150e07"
      />

      <Avatar
        body={body}
        look={avatarLook}
        visible={cameraMode === 'third'}
        reducedMotion={reducedMotion}
      />

      {navigation === 'touch' ? (
        <TouchControls
          enabled={controlsEnabled}
          kneeling={kneeling}
          room={plan.room}
          obstacles={plan.obstacles}
          blockers={plan.blockers}
          spawn={spawn}
          nav={touchNav}
          body={body}
          rig={rig}
          cameraMode={cameraMode}
          moveIntent={moveIntent}
          reducedMotion={reducedMotion}
        />
      ) : (
        <PlayerControls
          enabled={controlsEnabled}
          kneeling={kneeling}
          onToggleKneel={onToggleKneel}
          onToggleCamera={onToggleCamera}
          reducedMotion={reducedMotion}
          room={plan.room}
          obstacles={plan.obstacles}
          blockers={plan.blockers}
          spawn={spawn}
          body={body}
          rig={rig}
          cameraMode={cameraMode}
          moveIntent={moveIntent}
          onLockChange={onLockChange}
          onLockError={onLockError}
        />
      )}
    </>
  );
};
