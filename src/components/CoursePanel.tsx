import { useState, type ReactNode } from 'react';
import type { ActiveCourses, BookIndex, CommentView, CourseGroup, StudyRef } from '../lib/bookIndex';
import type { BookStatus, Deviation } from '../lib/deviation';
import type { Color } from '../shared/book';

const colorName = (c: Color) => (c === 'white' ? 'White' : 'Black');

export function StudyLink({ study: s, showCourse = true }: { study: StudyRef; showCourse?: boolean }) {
  return (
    <a href={s.url} target="_blank" rel="noreferrer" className="study-link" title="Open this study on chessly.com">
      {showCourse && <>{s.course.name} › </>}
      {s.chapter.name} › {s.study.name}
    </a>
  );
}

function StudyList({ studies, showCourse = false }: { studies: StudyRef[]; showCourse?: boolean }) {
  const [open, setOpen] = useState(false);
  const shown = open ? studies : studies.slice(0, 2);
  return (
    <span className="studies">
      {shown.map((s, i) => (
        <span key={s.idx}>
          {i > 0 && ', '}
          <StudyLink study={s} showCourse={showCourse} />
        </span>
      ))}
      {studies.length > shown.length && (
        <button type="button" className="link" onClick={() => setOpen(true)}>
          +{studies.length - shown.length} more
        </button>
      )}
    </span>
  );
}

export function CommentText({ text }: { text: string }) {
  return (
    <div className="comment-text">
      {text.split(/\n{2,}/).map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  );
}

/**
 * Shows the first comment and folds the rest. Positions near the start carry one
 * introduction per study that passes through them (208 at the starting position
 * in a full export), which would otherwise bury the board under text.
 */
function Folded({ count, children }: { count: number; children: (shown: number) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const shown = open ? count : Math.min(1, count);
  return (
    <>
      {children(shown)}
      {count > shown && (
        <button type="button" className="link more-comments" onClick={() => setOpen(true)}>
          {count - shown} more {count - shown === 1 ? 'explanation' : 'explanations'} from other studies
        </button>
      )}
    </>
  );
}

function Comments({ comments, showCourse }: { comments: CommentView[]; showCourse?: boolean }) {
  return (
    <Folded count={comments.length}>
      {shown => comments.slice(0, shown).map((c, i) => (
        <div className="comment" key={i}>
          {c.text ? <CommentText text={c.text} /> : <p className="muted">(Arrows only, no text.)</p>}
          <div className="source">
            — <StudyList studies={c.studies} showCourse={showCourse} />
          </div>
        </div>
      ))}
    </Folded>
  );
}

interface CandidatesProps {
  groups: CourseGroup[];
  inactive: CourseGroup[];
  onPlay: (san: string, next: string) => void;
}

export function Candidates({ groups, inactive, onPlay }: CandidatesProps) {
  if (!groups.length && !inactive.length) return null;
  return (
    <div className="card candidates">
      <h2>Course moves</h2>
      {!groups.length && <p className="muted">None of your active courses has a move here.</p>}
      {groups.map(g => (
        <div key={g.course.id} className={`course-group ${g.mine ? 'mine' : 'theirs'}`}>
          <h3>
            <span className={`swatch ${g.mine ? 'mine' : 'theirs'}`} aria-hidden />
            {g.course.name} <span className="muted">· {g.mine ? 'your move' : 'opponent replies covered'}</span>
          </h3>
          <ul>
            {g.candidates.map(c => (
              <li key={c.san} className="candidate">
                <button type="button" className="san" onClick={() => onPlay(c.san, c.next)} title="Play this move">
                  {c.san}
                </button>
                <div className="candidate-body">
                  {c.comments.length ? (
                    <Folded count={c.comments.length}>
                      {shown => c.comments.slice(0, shown).map((cm, i) => (cm.text ? <CommentText key={i} text={cm.text} /> : null))}
                    </Folded>
                  ) : (
                    <p className="muted">No explanation for this move.</p>
                  )}
                  <div className="source">
                    Taught in <StudyList studies={c.studies} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {inactive.length > 0 && (
        <p className="inactive-moves muted">
          Inactive courses here:{' '}
          {inactive.map((g, i) => (
            <span key={g.course.id}>
              {i > 0 && '; '}
              {g.course.name} ({g.candidates.map(c => c.san).join(', ')})
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

interface WhyProps {
  lastMove: string | null;
  comments: CommentView[];
  /** Comment texts already shown next to a course move, which this card leaves out. */
  shownInline: ReadonlySet<string>;
  showMarks: boolean;
  onToggleMarks: (v: boolean) => void;
}

export function WhyThatMove({ lastMove, comments, shownInline, showMarks, onToggleMarks }: WhyProps) {
  const hasMarks = comments.some(c => c.arrows || c.highlights);
  const rest = comments.filter(c => !c.text || !shownInline.has(c.text));
  if (!rest.length && !hasMarks) return null;
  return (
    <div className="card why">
      <h2>{!rest.length ? 'Course marks' : lastMove ? `Why ${lastMove}?` : 'About this position'}</h2>
      {rest.length > 0 && <Comments comments={rest} showCourse />}
      {hasMarks && (
        <label className="toggle">
          <input type="checkbox" checked={showMarks} onChange={e => onToggleMarks(e.target.checked)} /> Show threats{' '}
          <span className="swatch threat" aria-hidden /> and opportunities <span className="swatch opportunity" aria-hidden /> on the board
        </label>
      )}
    </div>
  );
}

const sanList = (groups: CourseGroup[]) => [...new Set(groups.flatMap(g => g.candidates.map(c => c.san)))].join(' or ');

function deviationText(d: Deviation): { title: string; detail: string } {
  const g = d.expected[0];
  const study = g?.candidates[0]?.studies[0]?.study.name ?? 'the course';
  const mine = d.expected.filter(x => x.mine);
  const theirs = d.expected.filter(x => !x.mine);
  if (mine.length) {
    return {
      title: `You left ${mine[0].candidates[0].studies[0].study.name} at ${d.number} ${d.played}`,
      detail: `the course plays ${sanList(mine)} here.`,
    };
  }
  return {
    title: `${d.number} ${d.played} isn’t covered by ${study}`,
    detail: `the course prepares for ${sanList(theirs)} here.`,
  };
}

export function OutOfBook({ status, onJump }: { status: BookStatus; onJump: (stepIndex: number) => void }) {
  if (status.kind === 'in-book') return null;
  if (status.kind === 'never') return <div className="banner neutral">This position isn’t in your active courses.</div>;
  if (status.kind === 'line-ended') {
    return (
      <div className="banner warn" role="status">
        <div>
          <strong>Past the end of the course line</strong> — it stopped at move {status.number.replace(/\.+$/, '')}.
        </div>
        <button type="button" onClick={() => onJump(status.index)}>
          Jump back
        </button>
      </div>
    );
  }
  const { title, detail } = deviationText(status.deviation);
  return (
    <div className="banner warn" role="status">
      <div>
        <strong>{title}</strong> — {detail}
      </div>
      <button type="button" onClick={() => onJump(status.deviation.index)}>
        Jump back
      </button>
    </div>
  );
}

export function Transpositions({ index, keyFen, active }: { index: BookIndex; keyFen: string; active: ActiveCourses }) {
  const studies = index.studiesAt(keyFen);
  if (studies.length < 2) return null;
  return (
    <div className="card">
      <h2>This position appears in {studies.length} studies</h2>
      <ul className="plain">
        {studies.map(s => (
          <li key={s.idx} className={active && !active.has(s.course.id) ? 'inactive' : ''}>
            <StudyLink study={s} />
            {active && !active.has(s.course.id) && <span className="muted"> (inactive)</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function GameCheck({ devs, hasMoves, onJump }: { devs: Partial<Record<Color, Deviation>>; hasMoves: boolean; onJump: (stepIndex: number) => void }) {
  if (!hasMoves) return null;
  return (
    <div className="card game-check">
      <h2>Game check</h2>
      <p className="muted">For the line on the board (through to the end of its main line):</p>
      <ul className="plain">
        {(['white', 'black'] as const).map(side => {
          const d = devs[side];
          return (
            <li key={side}>
              <strong>{colorName(side)}:</strong>{' '}
              {d ? (
                <>
                  left the book with{' '}
                  <button type="button" className="link" onClick={() => onJump(d.index + 1)}>
                    {d.number} {d.played}
                  </button>{' '}
                  — the courses have {sanList(d.expected)}.
                </>
              ) : (
                <span className="muted">no deviation from the active courses.</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
