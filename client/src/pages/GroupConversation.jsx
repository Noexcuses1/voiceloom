import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Avatar } from '../components/ui/Avatar';
import { EmptyState } from '../components/ui/EmptyState';
import { FullPageLoader, Spinner } from '../components/ui/Spinner';
import { withIds } from '../lib/utils';

export function GroupConversation() {
  const { id, conversationId } = useParams();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [participants, setParticipants] = useState([]);
  const [title, setTitle] = useState('Group conversation');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [toId, setToId] = useState('');
  const [sending, setSending] = useState(false);
  const [autoPlay, setAutoPlay] = useState(true);
  const scrollRef = useRef(null);
  const audioRef = useRef(null);

  useEffect(() => {
    api(`/api/group-conversations/${conversationId}`)
      .then(({ conversation, participants }) => {
        setTitle(conversation.title);
        setMessages(conversation.messages || []);
        setParticipants(withIds(participants));
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const charName = (characterId) => participants.find((p) => p.id === characterId)?.name;
  const charAvatar = (characterId) => participants.find((p) => p.id === characterId) || {};

  async function send() {
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    setInput('');
    setToId('');
    try {
      const { messages: replies } = await api(`/api/group-conversations/${conversationId}/message`, {
        method: 'POST',
        body: { text, addressedCharacterId: toId || undefined },
      });
      const merged = [...messages, { speaker: 'user', characterName: 'You', content: text, timestamp: new Date().toISOString() }, ...replies];
      setMessages(merged);

      if (autoPlay) {
        const last = replies[replies.length - 1];
        if (last?.audioDataUri) playAudio(last.audioDataUri);
      }
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSending(false);
    }
  }

  function playAudio(dataUri) {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = dataUri;
      audioRef.current.play().catch(() => {});
    }
  }

  async function endConversation() {
    try {
      await api(`/api/group-conversations/${conversationId}/end`, { method: 'POST' });
      toast.success('Conversation ended');
    } catch (e) {
      toast.error(e.message);
    }
  }

  if (loading) return <FullPageLoader label="Loading conversation…" />;

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <div className="flex items-center gap-3">
          <Link to={`/groups/${id}`} className="text-slate-500 hover:text-slate-300">← Back</Link>
          <div>
            <h1 className="font-semibold text-white">{title}</h1>
            <p className="text-xs text-slate-500">{participants.length} participant{participants.length === 1 ? '' : 's'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button className="btn-secondary !px-3 !py-1.5 text-xs" onClick={endConversation}>End</button>
          <label className="flex items-center gap-2 text-xs text-slate-400">
            <input type="checkbox" checked={autoPlay} onChange={(e) => setAutoPlay(e.target.checked)} className="h-3.5 w-3.5 accent-brand-500" />
            Auto-play voices
          </label>
        </div>
      </header>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 && (
          <EmptyState
            icon="💬"
            title="Say hello to the group"
            description="Your characters will take turns responding in their own voices."
          />
        )}
        {messages.map((m, i) => (
          <MessageBubble
            key={i}
            message={m}
            isUser={m.speaker === 'user'}
            name={m.speaker === 'user' ? 'You' : m.characterName || charName(m.characterId)}
            avatar={charAvatar(m.characterId)}
            onPlay={m.audioDataUri ? () => playAudio(m.audioDataUri) : null}
          />
        ))}
        {sending && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner className="h-4 w-4" /> The group is thinking…
          </div>
        )}
      </div>

      <footer className="border-t border-white/[0.06] px-4 py-3">
        <div className="mx-auto flex max-w-3xl flex-col gap-2">
          {participants.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">Reply to:</span>
              <select className="field !w-auto !py-1.5 text-xs" value={toId} onChange={(e) => setToId(e.target.value)}>
                <option value="">Everyone</option>
                {participants.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          )}
          <div className="flex gap-2">
            <input
              className="field flex-1"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && send()}
              placeholder="Type a message to the group…"
              disabled={sending}
            />
            <button className="btn-primary" onClick={send} disabled={sending || !input.trim()}>
              Send
            </button>
          </div>
        </div>
      </footer>

      <audio ref={audioRef} className="hidden" />
    </div>
  );
}

function MessageBubble({ message, isUser, name, avatar, onPlay }) {
  return (
    <div className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
      {!isUser && <Avatar name={avatar?.name || name} src={avatar?.avatarUrl} color={avatar?.avatarColor} size="sm" />}
      <div className={`max-w-[80%] ${isUser ? 'items-end' : ''}`}>
        <p className={`mb-1 text-xs font-medium ${isUser ? 'text-right text-brand-300' : 'text-slate-400'}`}>
          {name}
        </p>
        <div
          className={`rounded-2xl px-4 py-2.5 text-sm ${
            isUser ? 'bg-brand-600 text-white' : 'bg-white/[0.06] text-slate-200'
          }`}
        >
          {message.content}
        </div>
        {onPlay && (
          <button onClick={onPlay} className="mt-1 text-xs text-brand-300 hover:text-brand-200">
            ▶ Play voice
          </button>
        )}
      </div>
    </div>
  );
}
