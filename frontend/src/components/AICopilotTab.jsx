import { reportFetch } from '../auth/api';
import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  Sparkles,
  Send,
  Code2,
  ChevronDown,
  ChevronUp,
  Table as TableIcon,
  BarChart3,
  Copy,
  Check,
  Download,
  Key,
  RotateCcw,
  Bot,
  User,
  AlertCircle,
  HelpCircle,
  Flame,
  TrendingUp,
  Trash2
} from 'lucide-react';
import DynamicAIChart from './DynamicAIChart';

const QUICK_DASHBOARDS = [
  { label: '🏆 Outlet Leaderboard', query: 'Compare total sales revenue and bill count across all outlets for this month' },
  { label: '🍬 Top 10 Sweets & Savouries', query: 'Show me the top 10 selling products by revenue with their total quantity and revenue' },
  { label: '📈 Daily Trajectory', query: 'Show daily revenue and bill count trend for October 2026' },
  { label: '⏰ Peak Rush Hours', query: 'Show hourly sales distribution by hour of the day with total revenue and invoices' },
  { label: '⚠️ Spoilage & Wastage', query: 'Show top 10 wasted items by purchase cost loss and quantity with wastage reasons' },
  { label: '💳 Tender Breakdown', query: 'Show payment mode breakdown by total amount collected and percentage' },
];

export default function AICopilotTab({
  startDate,
  endDate,
  locationId,
  locations = [],
  initialPrompt = '',
  onClearInitialPrompt
}) {
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [suggestedQuestions, setSuggestedQuestions] = useState([]);
  const [apiKey, setApiKey] = useState(localStorage.getItem('bikaner_openai_key') || '');
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [keyInput, setKeyInput] = useState(apiKey);
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [expandedSql, setExpandedSql] = useState({});
  const [showTableMap, setShowTableMap] = useState({});

  const chatEndRef = useRef(null);

  // Auto-run initialPrompt if passed from main dashboard charts
  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      handleSendMessage(initialPrompt.trim());
      if (onClearInitialPrompt) onClearInitialPrompt();
    }
  }, [initialPrompt]);

  // Fetch suggested questions
  useEffect(() => {
    reportFetch('/api/ai/suggested-questions')
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) setSuggestedQuestions(data);
      })
      .catch(err => console.error('Failed to load suggestions:', err));
  }, []);

  // Auto-scroll chat to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSaveKey = () => {
    const trimmed = keyInput.trim();
    setApiKey(trimmed);
    localStorage.setItem('bikaner_openai_key', trimmed);
    setShowKeyModal(false);
  };

  const handleClearChat = () => {
    setMessages([]);
  };

  const handleSendMessage = async (userPrompt) => {
    const promptToSend = userPrompt || inputMessage;
    if (!promptToSend.trim()) return;

    if (!apiKey) {
      setShowKeyModal(true);
      return;
    }

    const newUserMessage = {
      role: 'user',
      content: promptToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages(prev => [...prev, newUserMessage]);
    setInputMessage('');
    setLoading(true);

    try {
      const history = messages.slice(-4).map(m => ({
        role: m.role,
        content: m.content
      }));

      const res = await reportFetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: promptToSend,
          history,
          apiKey,
          filters: {
            startDate,
            endDate,
            locationId,
          }
        })
      });

      const data = await res.json();

      if (!data.success) {
        setMessages(prev => [
          ...prev,
          {
            role: 'assistant',
            error: true,
            content: data.error || 'Failed to retrieve answer from database.',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          }
        ]);
      } else {
        setMessages(prev => [
          ...prev,
          {
            role: 'assistant',
            content: data.answer,
            sql: data.sql,
            tableData: data.data,
            rowCount: data.rowCount,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          }
        ]);
      }
    } catch (err) {
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          error: true,
          content: 'Network or server error while querying AI backend.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const toggleSql = (idx) => {
    setExpandedSql(prev => ({ ...prev, [idx]: !prev[idx] }));
  };

  const copyAnswer = (text, idx) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const downloadTableCSV = (data, idx) => {
    if (!data || data.length === 0) return;
    const headers = Object.keys(data[0]);
    const csvRows = [
      headers.join(','),
      ...data.map(row =>
        headers.map(field => {
          const val = row[field] === null || row[field] === undefined ? '' : row[field];
          return `"${String(val).replace(/"/g, '""')}"`;
        }).join(',')
      )
    ];

    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `bikaner_ai_query_${idx + 1}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', minHeight: 'calc(100vh - 200px)' }}>
      {/* 1. Header Banner & API Key Status */}
      <div className="dashboard-card" style={{ padding: '1rem 1.5rem', background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.08), rgba(245, 158, 11, 0.05))' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ background: 'linear-gradient(135deg, #6366F1, #8B5CF6)', color: '#fff', padding: '0.5rem', borderRadius: '10px', boxShadow: '0 4px 12px rgba(99, 102, 241, 0.3)' }}>
              <Sparkles size={22} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Bikaner Elite AI Copilot</h2>
                <span className="badge badge-indigo">GPT-4o + SQL Server</span>
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Ask questions about sales, branch comparisons, peak hours, and wastage in plain English.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              className="btn-preset"
              onClick={() => setShowKeyModal(true)}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', border: apiKey ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(239, 68, 68, 0.4)' }}
            >
              <Key size={14} style={{ color: apiKey ? 'var(--accent-emerald)' : '#EF4444' }} />
              {apiKey ? 'API Key Configured' : 'Configure OpenAI Key'}
            </button>

            {messages.length > 0 && (
              <button className="btn-icon" onClick={handleClearChat} title="Reset Conversation">
                <RotateCcw size={16} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Quick Visual Dashboards Launcher */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', overflowX: 'auto', paddingBottom: '0.25rem' }}>
        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
          ⚡ 1-Click Dashboards:
        </span>
        {QUICK_DASHBOARDS.map((qd, i) => (
          <button
            key={i}
            className="btn-preset"
            style={{
              padding: '0.35rem 0.75rem',
              fontSize: '0.75rem',
              whiteSpace: 'nowrap',
              borderRadius: '20px',
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-card)'
            }}
            onClick={() => handleSendMessage(qd.query)}
            disabled={loading}
          >
            {qd.label}
          </button>
        ))}
      </div>

      {/* 2. API Key Modal */}
      {showKeyModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(6px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100,
          padding: '1rem'
        }}>
          <div className="dashboard-card" style={{ maxWidth: '500px', width: '100%', padding: '1.75rem', background: 'var(--bg-secondary)', border: '1px solid var(--border-focus)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
              <Key size={20} style={{ color: 'var(--accent-gold)' }} />
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>OpenAI API Key Configuration</h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
              Enter your OpenAI API Key to enable the AI Data Assistant. Your key is stored securely in your browser's local storage and used only to query your SQL Server database.
            </p>
            <input
              type="password"
              className="custom-input"
              placeholder="sk-..."
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              style={{ width: '100%', marginBottom: '1.25rem', fontFamily: 'var(--font-mono)' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button className="btn-preset" onClick={() => setShowKeyModal(false)}>Cancel</button>
              <button className="btn-primary" onClick={handleSaveKey}>Save Key</button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Main Chat Container */}
      <div className="dashboard-card" style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '620px', padding: 0, overflow: 'hidden' }}>
        {/* Messages Scroll Area */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {messages.length === 0 && (
            <div style={{ margin: 'auto', maxWidth: '680px', textAlign: 'center', padding: '1.5rem 0' }}>
              <div style={{ width: '56px', height: '56px', borderRadius: '16px', background: 'rgba(99, 102, 241, 0.15)', color: 'var(--accent-indigo)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
                <Bot size={28} />
              </div>
              <h3 style={{ fontSize: '1.3rem', fontWeight: 800, marginBottom: '0.5rem' }}>
                How can I assist your business today?
              </h3>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: '1.5rem' }}>
                I am directly connected to your live <strong>RanceLab FR8HODB</strong> database. Ask me about store sales, best-selling sweets, hourly billing volume, tender reconciliation, or food wastage.
              </p>

              {/* Suggestions Grid */}
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.75rem' }}>
                  Suggested Questions
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '0.65rem' }}>
                  {suggestedQuestions.map((q, idx) => (
                    <button
                      key={idx}
                      className="payment-card"
                      style={{
                        padding: '0.75rem 1rem',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'all 0.2s ease',
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-input)'
                      }}
                      onClick={() => handleSendMessage(q.question)}
                    >
                      <div style={{ fontSize: '0.72rem', color: 'var(--accent-gold)', fontWeight: 700, textTransform: 'uppercase' }}>
                        {q.category}
                      </div>
                      <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                        "{q.question}"
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Chat Messages */}
          {messages.map((msg, idx) => (
            <div
              key={idx}
              style={{
                display: 'flex',
                gap: '0.85rem',
                alignItems: 'flex-start',
                alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                maxWidth: msg.role === 'user' ? '80%' : '90%',
              }}
            >
              {msg.role === 'assistant' && (
                <div style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: msg.error ? 'rgba(239, 68, 68, 0.15)' : 'linear-gradient(135deg, #6366F1, #8B5CF6)',
                  color: msg.error ? '#EF4444' : '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  {msg.error ? <AlertCircle size={18} /> : <Bot size={18} />}
                </div>
              )}

              <div style={{
                background: msg.role === 'user' ? 'linear-gradient(135deg, #F59E0B, #D97706)' : 'var(--bg-input)',
                color: msg.role === 'user' ? '#000' : 'var(--text-primary)',
                padding: '1rem 1.25rem',
                borderRadius: '14px',
                border: msg.role === 'user' ? 'none' : '1px solid var(--border-subtle)',
                boxShadow: 'var(--shadow-sm)',
                fontSize: '0.9rem',
                lineHeight: '1.6'
              }}>
                {/* Content */}
                {msg.role === 'assistant' ? (
                  <div className="markdown-content">
                    <ReactMarkdown>{msg.content}</ReactMarkdown>
                  </div>
                ) : (
                  <div style={{ whiteSpace: 'pre-wrap', fontWeight: 600 }}>
                    {msg.content}
                  </div>
                )}

                {/* Generated SQL Accordion */}
                {msg.sql && (
                  <div style={{ marginTop: '0.85rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.75rem' }}>
                    <button
                      onClick={() => toggleSql(idx)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-muted)',
                        fontSize: '0.75rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        cursor: 'pointer',
                        padding: 0
                      }}
                    >
                      <Code2 size={14} style={{ color: 'var(--accent-gold)' }} />
                      <span>{expandedSql[idx] ? 'Hide Generated SQL' : 'View Generated SQL Query'}</span>
                      {expandedSql[idx] ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>

                    {expandedSql[idx] && (
                      <pre style={{
                        marginTop: '0.5rem',
                        padding: '0.75rem',
                        background: '#06090F',
                        borderRadius: '8px',
                        fontSize: '0.75rem',
                        fontFamily: 'var(--font-mono)',
                        color: '#10B981',
                        overflowX: 'auto',
                        border: '1px solid rgba(255, 255, 255, 0.05)'
                      }}>
                        {msg.sql}
                      </pre>
                    )}
                  </div>
                )}

                {/* Dynamic Visual Chart & Dashboard */}
                {msg.tableData && msg.tableData.length > 0 && (
                  <DynamicAIChart data={msg.tableData} />
                )}

                {/* Embedded Result Data Table Toggle */}
                {msg.tableData && msg.tableData.length > 0 && (
                  <div style={{ marginTop: '0.85rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                      <button
                        onClick={() => setShowTableMap(prev => ({ ...prev, [idx]: !prev[idx] }))}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--text-muted)',
                          fontSize: '0.75rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          cursor: 'pointer',
                          padding: 0
                        }}
                      >
                        <TableIcon size={14} style={{ color: 'var(--accent-emerald)' }} />
                        <span>{showTableMap[idx] ? 'Hide Raw Data Table' : `View Data Table (${msg.rowCount} rows)`}</span>
                        {showTableMap[idx] ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>

                      <button
                        className="btn-preset"
                        style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                        onClick={() => downloadTableCSV(msg.tableData, idx)}
                      >
                        <Download size={12} /> CSV
                      </button>
                    </div>

                    {showTableMap[idx] && (
                      <div className="table-container" style={{ maxHeight: '200px' }}>
                        <table className="data-table" style={{ fontSize: '0.78rem' }}>
                          <thead>
                            <tr>
                              {Object.keys(msg.tableData[0]).map(col => (
                                <th key={col} className={typeof msg.tableData[0][col] === 'number' ? 'num-cell' : ''}>
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {msg.tableData.slice(0, 10).map((row, rIdx) => (
                              <tr key={rIdx}>
                                {Object.keys(msg.tableData[0]).map(col => {
                                  const val = row[col];
                                  const isNum = typeof val === 'number';
                                  return (
                                    <td key={col} className={isNum ? 'num-cell' : ''}>
                                      {isNum ? (col.toLowerCase().includes('amount') || col.toLowerCase().includes('revenue') || col.toLowerCase().includes('cost') || col.toLowerCase().includes('price') || col.toLowerCase().includes('ticketsize') ? `₹${val.toLocaleString()}` : val.toLocaleString()) : String(val ?? '')}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* Footer Actions */}
                {msg.role === 'assistant' && !msg.error && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.65rem' }}>
                    <button
                      onClick={() => copyAnswer(msg.content, idx)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-muted)',
                        fontSize: '0.72rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.25rem'
                      }}
                      title="Copy Answer"
                    >
                      {copiedIndex === idx ? <Check size={12} style={{ color: 'var(--accent-emerald)' }} /> : <Copy size={12} />}
                      {copiedIndex === idx ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
              </div>

              {msg.role === 'user' && (
                <div style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: 'var(--bg-card-solid)',
                  color: 'var(--text-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  border: '1px solid var(--border-subtle)'
                }}>
                  <User size={18} />
                </div>
              )}
            </div>
          ))}

          {/* Loading Indicator */}
          {loading && (
            <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'center', alignSelf: 'flex-start' }}>
              <div style={{
                width: '34px',
                height: '34px',
                borderRadius: '10px',
                background: 'linear-gradient(135deg, #6366F1, #8B5CF6)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <Bot size={18} />
              </div>
              <div style={{
                background: 'var(--bg-input)',
                padding: '0.85rem 1.25rem',
                borderRadius: '14px',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                fontSize: '0.85rem',
                color: 'var(--text-secondary)'
              }}>
                <div className="spinner" style={{ width: '16px', height: '16px', borderWidth: '2px' }} />
                <span>Consulting FR8HODB database & synthesizing insights...</span>
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Suggested Quick Question Pills at Bottom */}
        {messages.length > 0 && !loading && (
          <div style={{
            padding: '0.5rem 1rem',
            background: 'var(--bg-secondary)',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            gap: '0.5rem',
            overflowX: 'auto',
            whiteSpace: 'nowrap'
          }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center' }}>Follow-ups:</span>
            {suggestedQuestions.slice(0, 3).map((q, i) => (
              <button
                key={i}
                className="btn-preset"
                style={{ fontSize: '0.72rem', padding: '0.2rem 0.6rem' }}
                onClick={() => handleSendMessage(q.question)}
              >
                {q.question}
              </button>
            ))}
          </div>
        )}

        {/* Input Bar */}
        <div style={{
          padding: '1rem 1.25rem',
          background: 'var(--bg-secondary)',
          borderTop: '1px solid var(--border-subtle)',
          display: 'flex',
          gap: '0.75rem',
          alignItems: 'center'
        }}>
          <input
            type="text"
            className="custom-input"
            style={{ flex: 1, padding: '0.75rem 1rem', fontSize: '0.9rem' }}
            placeholder={apiKey ? "Ask a question about sales, wastage, top items, or branches..." : "Please configure your OpenAI API Key first to chat"}
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage();
              }
            }}
            disabled={loading}
          />
          <button
            className="btn-primary"
            style={{ padding: '0.75rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            onClick={() => handleSendMessage()}
            disabled={loading || !inputMessage.trim()}
          >
            <Send size={16} /> Ask AI
          </button>
        </div>
      </div>
    </div>
  );
}
