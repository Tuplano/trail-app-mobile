import { View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { fonts } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import {
  type Area,
  INKS,
  LAYOUTS,
  OUTLINES,
  RAYS,
  SMALL_AREAS,
  type StampKind,
  stampTilt,
  wordsBlock,
} from './stamp-shapes';
import { arcText, fitText, MONO_WIDTH } from './stamp-text';
import { MOUNTAIN, placeTrail, type Trail } from './trail-path';

/** Below this width a stamp shows its outline and trail only, drawn bolder. */
export const SMALL_STAMP = 90;
// One not earned keeps its words a little longer: they are all it has to say,
// and three to a row on a 320 px phone is 85 px.
const SMALL_EMPTY_STAMP = 80;

// Inside the inner ring of a peak stamp.
const PEAK_AREA: Area = { x: 60, y: 60, width: 80, height: 80 };

export type StampProps = {
  kind: StampKind;
  /** Picks the lean, so the same stamp always leans the same way. */
  code: string;
  name: string;
  /** "14 FEB 2026", for an earned one. */
  date?: string | null;
  /** The shape of the route that earned it; null draws a mountain. */
  trail?: Trail | null;
  earned: boolean;
  /** What's left, under the name of one not earned: "best 16.8 km". */
  left?: string;
  size: number;
  /** What's behind it, to knock out the trail's start ring. The screen's background. */
  paper?: string;
  /** For screen readers. Leave out where the words around the stamp already say it. */
  label?: string;
};

/**
 * One stamp: the shape of its kind, the trail walked (a ring where it began,
 * a dot where it ended, or a triangle at a peak), its name and date. One not
 * earned yet is a dashed outline with its name and what's left.
 */
export function Stamp({
  kind,
  code,
  name,
  date,
  trail,
  earned,
  left,
  size,
  paper,
  label,
}: StampProps) {
  const colors = useColors();
  const small = size < (earned ? SMALL_STAMP : SMALL_EMPTY_STAMP);
  const behind = paper ?? colors.bg;

  return (
    <View
      accessible={label !== undefined}
      accessibilityRole={label === undefined ? undefined : 'image'}
      accessibilityLabel={label}
      importantForAccessibility={label === undefined ? 'no-hide-descendants' : 'yes'}
      accessibilityElementsHidden={label === undefined}
      style={{
        width: size,
        height: size,
        transform: [{ rotate: `${earned ? stampTilt(code) : 0}deg` }],
      }}>
      {/* The drawing itself says nothing to a screen reader: the label does. */}
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Svg width={size} height={size} viewBox="0 0 200 200">
          {earned ? (
            <Earned
              kind={kind}
              name={name}
              date={date ?? null}
              trail={trail ?? null}
              small={small}
              ink={colors[INKS[kind]]}
              paper={behind}
            />
          ) : (
            <NotEarned
              kind={kind}
              name={name}
              left={left ?? ''}
              small={small}
              line={colors.line3}
              nameColor={colors.muted2}
              leftColor={colors.muted3}
            />
          )}
        </Svg>
      </View>
    </View>
  );
}

function Earned({
  kind,
  name,
  date,
  trail,
  small,
  ink,
  paper,
}: {
  kind: StampKind;
  name: string;
  date: string | null;
  trail: Trail | null;
  small: boolean;
  ink: string;
  paper: string;
}) {
  const { edge, inner } = OUTLINES[kind];
  // The night stamp is inked all over, with its drawing left bare.
  const filled = kind === 'night';
  const pen = filled ? paper : ink;
  const ground = filled ? ink : paper;

  const words = !small && kind !== 'peak' ? LAYOUTS[kind] : null;
  const fit = words
    ? fitText(name.toUpperCase(), {
        width: words.width,
        maxSize: words.size,
        maxLines: 2,
        spacing: 0.05,
      })
    : null;
  const block = words && fit ? wordsBlock(words, fit.lines.length, fit.size) : null;
  const area = small ? SMALL_AREAS[kind] : (block?.area ?? PEAK_AREA);

  return (
    <>
      <Path
        d={edge}
        fill={filled ? ink : 'none'}
        stroke={ink}
        strokeWidth={small ? 9 : filled ? 1 : 3.4}
        strokeLinejoin="round"
      />
      {inner && !small ? <Path d={inner} fill="none" stroke={ink} strokeWidth={1.3} /> : null}

      {kind === 'sunrise'
        ? RAYS.map((ray) => (
            <Line
              key={ray.from.x}
              x1={ray.from.x}
              y1={ray.from.y}
              x2={ray.to.x}
              y2={ray.to.y}
              stroke={ink}
              strokeWidth={small ? 7 : 2.4}
              strokeLinecap="round"
            />
          ))
        : null}

      <Route trail={trail} area={area} pen={pen} ground={ground} small={small} peak={kind === 'peak'} />

      {!small && kind === 'peak' ? <Rim name={name} date={date} ink={ink} /> : null}

      {words && fit && block ? (
        <>
          {words.rule ? (
            <Line
              x1={words.rule[0]}
              y1={block.ruleY}
              x2={words.rule[1]}
              y2={block.ruleY}
              stroke={ink}
              strokeWidth={1.3}
            />
          ) : null}
          {fit.lines.map((line, i) => (
            <SvgText
              key={line}
              x={100}
              y={block.nameY[i]}
              fill={pen}
              fontFamily={fonts.display[700]}
              fontWeight="700"
              fontSize={fit.size}
              letterSpacing={fit.size * 0.05}
              textAnchor="middle">
              {line}
            </SvgText>
          ))}
          {date ? (
            <SvgText
              x={100}
              y={block.dateY}
              fill={pen}
              fontFamily={fonts.mono[400]}
              fontSize={words.dateSize}
              textAnchor="middle">
              {date}
            </SvgText>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/** The walk itself, or a mountain when there's none to draw. */
function Route({
  trail,
  area,
  pen,
  ground,
  small,
  peak,
}: {
  trail: Trail | null;
  area: Area;
  pen: string;
  ground: string;
  small: boolean;
  peak: boolean;
}) {
  const placed = placeTrail(trail, area);
  const width = small ? 10 : 3.6;

  if (!placed) {
    const mountain = placeTrail(MOUNTAIN, area)!;
    return (
      <Path
        d={mountain.d}
        fill="none"
        stroke={pen}
        strokeWidth={width}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    );
  }

  const { d, start, end, far } = placed;
  const mark = small ? 2 : 1;
  return (
    <>
      <Path
        d={d}
        fill="none"
        stroke={pen}
        strokeWidth={width}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <Circle
        cx={start.x}
        cy={start.y}
        r={4.4 * mark}
        fill={ground}
        stroke={pen}
        strokeWidth={2.6 * mark}
      />
      {peak ? (
        <Path
          d={`M${far.x - 7.5 * mark} ${far.y + 3 * mark} L${far.x} ${far.y - 10 * mark} L${far.x + 7.5 * mark} ${far.y + 3 * mark} Z`}
          fill={pen}
        />
      ) : (
        <Circle cx={end.x} cy={end.y} r={4.8 * mark} fill={pen} />
      )}
    </>
  );
}

/** A peak stamp's words, round its rim: the name over the top, the date underneath. */
function Rim({ name, date, ink }: { name: string; date: string | null; ink: string }) {
  const top = arcText(name.toUpperCase(), {
    radius: 74,
    maxSize: 18,
    maxDegrees: 204,
    spacing: 0.1,
  });
  const bottom = date
    ? arcText(date, { radius: 87, maxSize: 14, maxDegrees: 120, spacing: 0.14 })
    : null;

  return (
    <>
      {top.letters.map((letter, i) => (
        <SvgText
          key={`top-${i}`}
          x={100}
          y={100 - 74}
          transform={`rotate(${letter.angle} 100 100)`}
          fill={ink}
          fontFamily={fonts.display[700]}
          fontWeight="700"
          fontSize={top.size}
          textAnchor="middle">
          {letter.char}
        </SvgText>
      ))}
      {bottom?.letters.map((letter, i) => (
        <SvgText
          key={`bottom-${i}`}
          x={100}
          y={100 + 87}
          // Turned the other way, so it reads left to right along the bottom.
          transform={`rotate(${-letter.angle} 100 100)`}
          fill={ink}
          fontFamily={fonts.display[700]}
          fontWeight="700"
          fontSize={bottom.size}
          textAnchor="middle">
          {letter.char}
        </SvgText>
      ))}
    </>
  );
}

// How wide the words may be inside each shape not yet earned.
const EMPTY_WIDTHS: Partial<Record<StampKind, number>> = { altitude: 134, night: 144, streak: 132 };

function NotEarned({
  kind,
  name,
  left,
  small,
  line,
  nameColor,
  leftColor,
}: {
  kind: StampKind;
  name: string;
  left: string;
  small: boolean;
  line: string;
  nameColor: string;
  leftColor: string;
}) {
  const edge = (
    <Path
      d={OUTLINES[kind].edge}
      fill="none"
      stroke={line}
      strokeWidth={small ? 6 : 2.6}
      strokeDasharray={small ? '16 13' : '7 8'}
      strokeLinejoin="round"
    />
  );
  if (small) return edge;

  const width = EMPTY_WIDTHS[kind] ?? 150;
  // Large in the box: these stamps are shown small, three to a row.
  const fit = fitText(name, { width, maxSize: 26, maxLines: 3 });
  const leftSize = left ? Math.min(21, width / (left.length * MONO_WIDTH)) : 0;
  const lineHeight = fit.size * 1.1;
  const height = fit.lines.length * lineHeight + (left ? leftSize + 8 : 0);
  // The arch and the gable have their room low down.
  const middle = kind === 'sunrise' || kind === 'climb' ? 112 : 100;
  const top = middle - height / 2;

  return (
    <>
      {edge}
      {fit.lines.map((text, i) => (
        <SvgText
          key={text}
          x={100}
          y={top + i * lineHeight + fit.size * 0.8}
          fill={nameColor}
          fontFamily={fonts.display[700]}
          fontWeight="700"
          fontSize={fit.size}
          textAnchor="middle">
          {text}
        </SvgText>
      ))}
      {left ? (
        <SvgText
          x={100}
          y={top + fit.lines.length * lineHeight + 8 + leftSize * 0.8}
          fill={leftColor}
          fontFamily={fonts.mono[400]}
          fontSize={leftSize}
          textAnchor="middle">
          {left}
        </SvgText>
      ) : null}
    </>
  );
}
