import type { BookCourse } from '../shared/book';

interface Props {
  courses: BookCourse[];
  inactive: string[];
  onChange: (inactive: string[]) => void;
  onClose: () => void;
}

/** Repertoire filter. Stores the *inactive* ids so courses from a newer export start out active. */
export function CourseFilter({ courses, inactive, onChange, onClose }: Props) {
  const set = (ids: string[], on: boolean) => onChange(on ? inactive.filter(id => !ids.includes(id)) : [...new Set([...inactive, ...ids])]);
  return (
    <div className="popover" role="dialog" aria-label="Active courses">
      <div className="popover-head">
        <h2>Active courses</h2>
        <button type="button" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      {(['white', 'black'] as const).map(color => {
        const list = courses.filter(c => c.color === color);
        if (!list.length) return null;
        return (
          <div key={color} className="filter-group">
            <h3>
              {color === 'white' ? 'White' : 'Black'}{' '}
              <button type="button" className="link" onClick={() => set(list.map(c => c.id), true)}>
                all
              </button>{' '}
              <button type="button" className="link" onClick={() => set(list.map(c => c.id), false)}>
                none
              </button>
            </h3>
            {list.map(c => (
              <label key={c.id}>
                <input type="checkbox" checked={!inactive.includes(c.id)} onChange={e => set([c.id], e.target.checked)} /> {c.name}
              </label>
            ))}
          </div>
        );
      })}
    </div>
  );
}
