'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  Search, RefreshCw, MessageSquare, Clock, Send, Check, X, 
  ChevronRight, ChevronLeft, Loader2, User, Building, Paperclip, AlertCircle
} from 'lucide-react';
import { newAdminApi, ChatSession, ChatMessage } from '@/lib/api/admin';

export default function SupportTicketsPanel() {
  // Filters
  const [filterSearch, setFilterSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterUserType, setFilterUserType] = useState('all');
  const [filterDate, setFilterDate] = useState('all');

  const [appliedFilters, setAppliedFilters] = useState({
    search: '',
    category: 'all',
    userType: 'all',
    dateFilter: 'all'
  });

  // Data states
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);

  // Selected active chat details (sliding drawer)
  const [activeSession, setActiveSession] = useState<ChatSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const chatPollTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Fetch support sessions list
  const fetchSessions = useCallback(async (pageNum = 1) => {
    setLoading(true);
    try {
      const response = await newAdminApi.listChatSessions({
        search: appliedFilters.search || undefined,
        category: appliedFilters.category === 'all' ? undefined : appliedFilters.category,
        userType: appliedFilters.userType === 'all' ? undefined : appliedFilters.userType,
        dateFilter: appliedFilters.dateFilter === 'all' ? undefined : appliedFilters.dateFilter,
        page: pageNum,
        limit: 10
      });

      setSessions(response.sessions || []);
      setTotalPages(response.totalPages || 1);
      setPage(pageNum);
      setTotalRecords(response.total || 0);

      // Update document title with pending/active ticket count
      const activeCount = (response.sessions || []).filter(
        s => s.status === 'pending' || s.status === 'active'
      ).length;
      if (activeCount > 0) {
        document.title = `(${activeCount}) Support Inbox | Ticpin Admin`;
      } else {
        document.title = 'Support Inbox | Ticpin Admin';
      }
    } catch (err) {
      console.error('Failed to load support chat sessions', err);
    } finally {
      setLoading(false);
    }
  }, [appliedFilters]);

  // Load chat messages for the selected session
  const loadChatMessages = useCallback(async (sessionId: string, silent = false) => {
    if (!silent) setLoadingMessages(true);
    try {
      const chatMsgs = await newAdminApi.getChatMessages(sessionId);
      setMessages(chatMsgs || []);
      
      // Auto mark as read when admin views the stream
      const hasUnread = chatMsgs.some(m => m.sender === 'user' && !m.isRead);
      if (hasUnread) {
        await newAdminApi.markChatAsRead(sessionId);
        // Refresh local session list quietly to clear unread counts
        const updated = sessions.map(s => 
          s.sessionId === sessionId ? { ...s, unreadCount: 0 } : s
        );
        setSessions(updated);
      }
    } catch (err) {
      console.error('Failed to load messages', err);
    } finally {
      if (!silent) setLoadingMessages(false);
    }
  }, [sessions]);

  // Scroll to chat bottom
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (messages.length > 0) {
      scrollToBottom();
    }
  }, [messages]);

  // Handle periodic lists polling
  useEffect(() => {
    fetchSessions(1);

    // Poll list every 12 seconds
    pollTimerRef.current = setInterval(() => {
      fetchSessions(page);
    }, 12000);

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [appliedFilters, fetchSessions, page]);

  // Handle active session chat polling
  useEffect(() => {
    if (activeSession) {
      loadChatMessages(activeSession.sessionId);

      // Poll current chat messages every 3 seconds for real-time responsiveness
      chatPollTimerRef.current = setInterval(() => {
        loadChatMessages(activeSession.sessionId, true);
      }, 3000);
    } else {
      if (chatPollTimerRef.current) {
        clearInterval(chatPollTimerRef.current);
        chatPollTimerRef.current = null;
      }
      setMessages([]);
    }

    return () => {
      if (chatPollTimerRef.current) clearInterval(chatPollTimerRef.current);
    };
  }, [activeSession, loadChatMessages]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedFilters({
      search: filterSearch,
      category: filterCategory,
      userType: filterUserType,
      dateFilter: filterDate
    });
    setPage(1);
  };

  const handleReset = () => {
    setFilterSearch('');
    setFilterCategory('all');
    setFilterUserType('all');
    setFilterDate('all');
    setAppliedFilters({
      search: '',
      category: 'all',
      userType: 'all',
      dateFilter: 'all'
    });
    setPage(1);
  };

  const handleAcceptSession = async (sessionId: string) => {
    try {
      await newAdminApi.acceptChatSession(sessionId);
      // reload lists and current session message logs
      fetchSessions(page);
      if (activeSession && activeSession.sessionId === sessionId) {
        setActiveSession(prev => prev ? { ...prev, status: 'active' } : null);
        loadChatMessages(sessionId);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to accept support session');
    }
  };

  const handleEndSession = async (sessionId: string) => {
    if (!confirm('Are you sure you want to end and close this support session?')) return;
    try {
      await newAdminApi.endChatSession(sessionId);
      fetchSessions(page);
      if (activeSession && activeSession.sessionId === sessionId) {
        setActiveSession(null);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to end support session');
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !replyText.trim() || sendingReply) return;

    setSendingReply(true);
    const msgText = replyText.trim();
    setReplyText('');

    try {
      const response = await newAdminApi.sendChatMessage(activeSession.sessionId, msgText);
      setMessages(prev => [...prev, response]);
      
      // Update session locally
      setSessions(prev => prev.map(s => 
        s.sessionId === activeSession.sessionId 
          ? { ...s, lastMessage: msgText, updatedAt: new Date().toISOString() } 
          : s
      ));
    } catch (err) {
      console.error('Failed to send reply', err);
      // Restore text on failure
      setReplyText(msgText);
      alert('Could not send message. Please try again.');
    } finally {
      setSendingReply(false);
    }
  };

  // Helper formatting dates
  const formatDateTime = (isoString?: string) => {
    if (!isoString) return '—';
    const date = new Date(isoString);
    return date.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  return (
    <div className="flex h-full flex-col bg-[#f3f7fa] p-5 overflow-hidden">
      {/* Title / Control Strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#edf1f4] bg-white px-5 py-4 shrink-0 rounded-t-lg">
        <div>
          <h2 className="text-base font-bold text-[#1f3644]">Support Tickets Inbox</h2>
          <p className="text-[11px] text-[#718794] font-medium mt-0.5">
            Manage live user & organizer support sessions with tabular &quot;God Mode&quot; control layout
          </p>
        </div>
        <button
          onClick={() => fetchSessions(page)}
          disabled={loading}
          className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-bold text-[#506774] shadow-sm transition hover:bg-[#f6f9fb] disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Inbox
        </button>
      </div>

      {/* Advanced Filter Panel */}
      <form onSubmit={handleSearch} className="bg-white border-x border-b border-[#edf1f4] px-5 py-4 shrink-0 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 items-end">
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#728994] mb-1.5">
            Search keyword
          </label>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search user name or email..."
              value={filterSearch}
              onChange={e => setFilterSearch(e.target.value)}
              className="w-full rounded-sm border border-[#dce4e9] bg-[#f8fbfd] pl-8 pr-3 py-1.5 text-xs text-[#24404d] placeholder-slate-400 focus:border-[#264755] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#728994] mb-1.5">
            Category Vertical
          </label>
          <select
            value={filterCategory}
            onChange={e => setFilterCategory(e.target.value)}
            className="w-full rounded-sm border border-[#dce4e9] bg-[#f8fbfd] px-3 py-2 text-xs text-[#24404d] focus:border-[#264755] focus:outline-none"
          >
            <option value="all">All Category Support</option>
            <option value="dining">Dining Partner Support</option>
            <option value="event">Event Support</option>
            <option value="play">Play (Turfs) Support</option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[#728994] mb-1.5">
            User Type Account
          </label>
          <select
            value={filterUserType}
            onChange={e => setFilterUserType(e.target.value)}
            className="w-full rounded-sm border border-[#dce4e9] bg-[#f8fbfd] px-3 py-2 text-xs text-[#24404d] focus:border-[#264755] focus:outline-none"
          >
            <option value="all">All User Tiers</option>
            <option value="user">Regular Customer</option>
            <option value="organizer">Merchant / Organizer</option>
          </select>
        </div>

        <div className="flex gap-2">
          <div className="flex-1">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#728994] mb-1.5">
              Raised Interval
            </label>
            <select
              value={filterDate}
              onChange={e => setFilterDate(e.target.value)}
              className="w-full rounded-sm border border-[#dce4e9] bg-[#f8fbfd] px-3 py-2 text-xs text-[#24404d] focus:border-[#264755] focus:outline-none"
            >
              <option value="all">All Time</option>
              <option value="yesterday">Yesterday</option>
              <option value="3days">Last 3 Days</option>
              <option value="week">Last 7 Days</option>
              <option value="2weeks">Last 14 Days</option>
            </select>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="submit"
              className="inline-flex h-9 items-center justify-center rounded-sm bg-[#264755] hover:bg-[#203e4b] px-4 text-xs font-bold text-white shadow-sm transition"
            >
              Search
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-9 items-center justify-center rounded-sm border border-[#dce4e9] bg-white hover:bg-slate-55 px-3 text-xs font-bold text-[#506774] shadow-sm transition"
            >
              Reset
            </button>
          </div>
        </div>
      </form>

      {/* Main Table Content */}
      <div className="flex-1 overflow-auto mt-4 rounded-b-lg border border-[#d3dde4] bg-white shadow-sm">
        <div className="min-w-full inline-block align-middle">
          <div className="overflow-hidden">
            <table className="min-w-full divide-y divide-[#e2e8ec] text-left text-sm">
              <thead className="bg-[#fbfcfd] text-[#213844]">
                <tr>
                  <th className="px-4 py-3.5 font-bold text-center w-14">S.No.</th>
                  <th className="px-4 py-3.5 font-bold">User / Account Info</th>
                  <th className="px-4 py-3.5 font-bold">Support Category</th>
                  <th className="px-4 py-3.5 font-bold">Last Message Preview</th>
                  <th className="px-4 py-3.5 font-bold">Last Activity</th>
                  <th className="px-4 py-3.5 font-bold text-center">Status</th>
                  <th className="px-4 py-3.5 font-bold text-center w-56">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1f4] bg-white">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-16 text-center text-sm text-[#657c88]">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="h-4.5 w-4.5 animate-spin text-[#264755]" />
                        Fetching support sessions...
                      </span>
                    </td>
                  </tr>
                ) : sessions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-16 text-center text-sm text-[#657c88]">
                      No active tickets found.
                    </td>
                  </tr>
                ) : (
                  sessions.map((session, index) => {
                    const sNo = (page - 1) * 10 + index + 1;
                    const hasUnread = (session?.unreadCount ?? 0) > 0;
                    return (
                      <tr key={session?.id || index} className={`hover:bg-[#fafcfd] transition-colors ${hasUnread ? 'bg-[#f4f7f9]/60' : ''}`}>
                        <td className="px-4 py-4 text-[#24404d] text-center font-medium">{sNo}</td>
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-2">
                            {session?.userType === 'organizer' ? (
                              <span title="Organizer Account"><Building className="w-4 h-4 text-sky-600 shrink-0" /></span>
                            ) : (
                              <span title="User Customer"><User className="w-4 h-4 text-emerald-600 shrink-0" /></span>
                            )}
                            <div>
                              <div className="font-bold text-[#1f3644] flex items-center gap-1.5">
                                {session?.userName || 'Customer Support Request'}
                                {hasUnread && (
                                  <span className="bg-rose-500 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded-full">
                                    {session.unreadCount} new
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#718794] mt-0.5">{session?.userEmail || ''}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4 uppercase text-[11px] font-bold tracking-wider text-[#455d69]">
                          {session?.category || 'general'}
                        </td>
                        <td className="px-4 py-4 text-[#455d69] max-w-xs truncate font-medium">
                          {session?.lastMessage || <span className="italic text-slate-400">No message sent</span>}
                        </td>
                        <td className="px-4 py-4 text-xs text-[#506774] font-medium">
                          {formatDateTime(session?.updatedAt || session?.createdAt)}
                        </td>
                        <td className="px-4 py-4 text-center">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-sm text-[10px] font-extrabold uppercase tracking-wide border ${
                            session?.status === 'pending'
                              ? 'bg-amber-50 text-amber-700 border-amber-250'
                              : session?.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-250'
                              : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}>
                            {session?.status || 'closed'}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            {session?.status === 'pending' && (
                              <button
                                onClick={() => session?.sessionId && handleAcceptSession(session.sessionId)}
                                className="inline-flex h-8 items-center justify-center rounded-sm bg-emerald-600 px-3.5 text-xs font-bold text-white transition hover:bg-emerald-700 shadow-sm"
                              >
                                Accept Ticket
                              </button>
                            )}
                            <button
                              onClick={() => setActiveSession(session)}
                              className="inline-flex h-8 items-center gap-1 justify-center rounded-sm bg-[#264755] px-3.5 text-xs font-bold text-white transition hover:bg-[#203e4b]"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              Chat & Reply
                            </button>
                            {session?.status && session.status !== 'closed' && (
                              <button
                                onClick={() => session?.sessionId && handleEndSession(session.sessionId)}
                                className="inline-flex h-8 items-center justify-center rounded-sm border border-rose-200 bg-white px-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50 transition"
                                title="Close & Resolve Session"
                              >
                                Close
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Pagination Row */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-[#edf1f4] bg-white px-5 py-4 shrink-0 rounded-b-lg">
          <div className="text-xs text-[#506774] font-semibold">
            Showing Page {page} of {totalPages}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => fetchSessions(page - 1)}
              disabled={page === 1}
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#d4dce1] text-[#506774] transition hover:bg-[#f4f8fa] disabled:opacity-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => fetchSessions(page + 1)}
              disabled={page === totalPages}
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#d4dce1] text-[#506774] transition hover:bg-[#f4f8fa] disabled:opacity-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Sliding Sidebar Chat Panel */}
      {activeSession && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs transition-opacity duration-300">
          <div className="w-full max-w-lg md:max-w-xl bg-white h-full flex flex-col shadow-2xl animate-slide-in relative border-l border-[#d3dde4]">
            {/* Drawer Header */}
            <div className="p-4 bg-[#264755] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setActiveSession(null)}
                  className="p-1 hover:bg-[#203e4b] rounded-sm transition"
                >
                  <X className="w-5 h-5 text-white" />
                </button>
                <div>
                  <h3 className="font-bold text-sm leading-tight">
                    {activeSession.userName || 'Ticket Details'}
                  </h3>
                  <div className="text-[11px] text-slate-300 mt-0.5 flex items-center gap-2">
                    <span>{activeSession.userEmail}</span>
                    <span>•</span>
                    <span className="uppercase">{activeSession.category}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {activeSession.status === 'pending' && (
                  <button
                    onClick={() => handleAcceptSession(activeSession.sessionId)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-3 py-1.5 rounded-sm shadow-sm transition"
                  >
                    Accept Ticket
                  </button>
                )}
                {activeSession.status !== 'closed' && (
                  <button
                    onClick={() => handleEndSession(activeSession.sessionId)}
                    className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-3 py-1.5 rounded-sm shadow-sm transition"
                  >
                    Close Session
                  </button>
                )}
              </div>
            </div>

            {/* Chat Body Streams */}
            <div className="flex-1 p-4 overflow-y-auto space-y-4 bg-[#f8fafc] scrollbar-thin">
              {loadingMessages ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-[#264755]" />
                  <span className="text-xs">Loading correspondence history...</span>
                </div>
              ) : messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-1.5">
                  <MessageSquare className="w-8 h-8 text-slate-300" />
                  <span className="text-xs font-semibold">No messages in this correspondence.</span>
                </div>
              ) : (
                messages.map((m, index) => {
                  const isAdmin = m?.sender === 'admin';
                  const isSystem = m?.sender === 'system';

                  if (isSystem) {
                    return (
                      <div key={m?.id || index} className="flex justify-center my-2">
                        <div className="bg-[#f0f4f7] border border-[#d3dde4] text-[#455d69] text-[11px] px-3.5 py-1.5 rounded-md text-center max-w-[85%] font-medium">
                          {m?.message || ''}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={m?.id || index} className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[75%] rounded-md px-3.5 py-2 text-xs shadow-sm flex flex-col gap-1 ${
                        isAdmin 
                          ? 'bg-[#264755] text-white rounded-tr-none' 
                          : 'bg-white border border-[#d3dde4] text-[#1f3644] rounded-tl-none'
                      }`}>
                        <p className="leading-relaxed whitespace-pre-wrap font-medium">{m?.message || ''}</p>
                        <span className={`text-[9px] self-end mt-0.5 ${isAdmin ? 'text-slate-300' : 'text-slate-400'}`}>
                          {m?.createdAt ? new Date(m.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) : '—'}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Chat Footer Reply Form */}
            {activeSession.status !== 'closed' ? (
              <form onSubmit={handleSendReply} className="p-3.5 border-t border-[#edf1f4] bg-white flex gap-2 items-center shrink-0">
                <input
                  type="text"
                  placeholder="Type a support reply..."
                  value={replyText}
                  onChange={e => setReplyText(e.target.value)}
                  disabled={sendingReply}
                  className="flex-1 px-3.5 py-2.5 border border-[#dce4e9] bg-[#f8fbfd] text-xs rounded-sm text-[#24404d] placeholder-slate-400 focus:border-[#264755] focus:outline-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={!replyText.trim() || sendingReply}
                  className="p-2.5 bg-[#264755] hover:bg-[#203e4b] text-white rounded-sm transition shadow-sm disabled:opacity-50 flex items-center justify-center"
                >
                  {sendingReply ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </form>
            ) : (
              <div className="p-4 border-t border-[#edf1f4] bg-slate-50 text-center text-xs text-slate-500 font-semibold flex items-center justify-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-slate-400" />
                This ticket has been resolved and closed.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
