import { Link, useNavigate } from 'react-router-dom';
import { Avatar } from '../ui/Avatar';

export function CharacterCard({ character, onArchive, onDuplicate, onFavorite, onDelete }) {
  const navigate = useNavigate();

  return (
    <div className="card group relative flex flex-col p-5 transition hover:border-white/15 hover:shadow-lg hover:shadow-black/30">
      <div className="flex items-start justify-between">
        <Avatar name={character.name} src={character.avatarUrl} color={character.avatarColor} size="lg" />
        <div className="flex gap-1 opacity-0 transition group-hover:opacity-100">
          <IconBtn title={character.isFavorite ? 'Unfavourite' : 'Favourite'} onClick={() => onFavorite(character)}>
            <svg className={character.isFavorite ? 'h-4 w-4 text-amber-400' : 'h-4 w-4'} viewBox="0 0 24 24" fill={character.isFavorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6">
              <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
            </svg>
          </IconBtn>
          <IconBtn title="Duplicate" onClick={() => onDuplicate(character)}>
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <rect x="9" y="9" width="12" height="12" rx="2" />
              <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
            </svg>
          </IconBtn>
          <IconBtn title="Edit" onClick={() => navigate(`/characters/${character.id}/edit`)}>
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M12 20h9M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
            </svg>
          </IconBtn>
        </div>
      </div>

      <h3 className="mt-4 text-lg font-semibold text-white">{character.name}</h3>
      {character.tagline && <p className="mt-0.5 text-sm text-slate-400">{character.tagline}</p>}
      {character.description && (
        <p className="mt-2 line-clamp-2 text-sm text-slate-500">{character.description}</p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {character.voice && <span className="chip">🎙️ {character.voice.name || 'Voiced'}</span>}
        {!character.voice && character.premadeVoiceName && <span className="chip">🔊 {character.premadeVoiceName}</span>}
        {character.relationship && <span className="chip">{character.relationship}</span>}
        {character.isFavorite && <span className="chip">★ Favourite</span>}
      </div>

      <div className="mt-5 flex gap-2">
        <Link
          to={`/call/${character.id}`}
          className="btn-primary flex-1 !py-2.5"
          onClick={(e) => {
            if (character.isArchived) e.preventDefault();
          }}
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
            <path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24 11.36 11.36 0 003.56.57 1 1 0 011 1V20a1 1 0 01-1 1C10.85 21 4 14.15 4 5a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.57a1 1 0 01-.25 1.01l-2.2 2.21z" />
          </svg>
          Call
        </Link>
        <Link to={`/characters/${character.id}/edit`} className="btn-secondary !py-2.5">
          Edit
        </Link>
        <button
          onClick={() => onArchive(character)}
          className="btn-secondary !px-3 !py-2.5"
          title={character.isArchived ? 'Restore' : 'Archive'}
        >
          {character.isArchived ? 'Restore' : 'Archive'}
        </button>
        <IconBtn title="Delete" onClick={() => onDelete(character)} danger>
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6h14z" />
          </svg>
        </IconBtn>
      </div>
    </div>
  );
}

export function IconBtn({ children, onClick, title, danger }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`rounded-lg p-1.5 transition ${
        danger
          ? 'text-slate-500 hover:bg-rose-500/10 hover:text-rose-400'
          : 'text-slate-400 hover:bg-white/5 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}
