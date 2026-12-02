import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { ChatMessageItem } from '../pm/ChatMessageItem';
import { PaperAirplaneIcon } from '../../components/icons';
import { BUTTON_PRIMARY_CLASSES } from '../../constants';
import { RichTextEditor } from '../../components/ui/RichTextEditor';
import { chatService, type ChatMessageRecord } from '../../services/chat';
import { getSocket, joinProjectRoom } from '../../services/socket';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';

// Socket en tiempo real; el polling es solo respaldo.
const POLLING_INTERVAL_MS = 20000;

/** Chat del proyecto con el negocio (mismo canal que ve el personal en el proyecto). */
export const PortalProjectChat: React.FC<{ projectId: string }> = ({ projectId }) => {
  const { currentUser } = useAuth();
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const fetchMessages = useCallback(async () => {
    try { setMessages(await chatService.getMessages(projectId)); }
    catch (err) { if (err instanceof ApiError && err.status !== 403) console.error('chat fetch:', err.message); }
  }, [projectId]);

  const append = useCallback((m: ChatMessageRecord) => {
    setMessages(prev => (prev.some(x => x.id === m.id) ? prev : [...prev, m]));
  }, []);

  useEffect(() => {
    fetchMessages();
    const interval = setInterval(fetchMessages, POLLING_INTERVAL_MS);
    const leave = joinProjectRoom(projectId);
    const socket = getSocket();
    const onMessage = (m: ChatMessageRecord) => { if (m?.projectId === projectId) append(m); };
    socket.on('chat:message', onMessage);
    return () => { clearInterval(interval); socket.off('chat:message', onMessage); leave?.(); };
  }, [projectId, fetchMessages, append]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [messages]);

  const send = async () => {
    if (!text.trim() || !currentUser) return;
    setSending(true);
    try {
      const m = await chatService.sendMessage({
        projectId,
        text: text.trim(),
        senderName: `${currentUser.name} ${currentUser.lastName || ''}`.trim() || currentUser.email,
      });
      append(m);
      setText('');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Error al enviar el mensaje');
    } finally { setSending(false); }
  };

  return (
    <div className="flex flex-col h-[60vh] min-h-[380px] rounded-lg border border-neutral-200 dark:border-neutral-700 overflow-hidden">
      <div className="flex-1 p-3 space-y-4 overflow-y-auto bg-neutral-50 dark:bg-neutral-900">
        {messages.length ? messages.map(m => (
          <ChatMessageItem key={m.id} message={m} isCurrentUser={currentUser?.id === m.senderId} />
        )) : <p className="text-center text-sm text-neutral-400 dark:text-neutral-500 pt-10">Aún no hay mensajes. Escríbele al negocio sobre tu proyecto.</p>}
        <div ref={endRef} />
      </div>
      <form onSubmit={e => { e.preventDefault(); send(); }} className="p-3 border-t border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 flex items-start gap-2">
        <div className="flex-grow min-w-0"><RichTextEditor value={text} onChange={setText} placeholder="Escribe tu mensaje…" /></div>
        <button type="submit" disabled={!text.trim() || sending} aria-label="Enviar mensaje"
          className={`${BUTTON_PRIMARY_CLASSES} !py-2 !px-3 rounded-lg flex items-center self-end shrink-0`}>
          <PaperAirplaneIcon /><span className="ml-1.5 hidden sm:inline text-sm">{sending ? 'Enviando…' : 'Enviar'}</span>
        </button>
      </form>
    </div>
  );
};
