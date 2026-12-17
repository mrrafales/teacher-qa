import React, { useState, useEffect, useRef } from 'react';
import { Plus, Trash2, Copy, CheckCircle, Loader, RefreshCw, Monitor, X, Play, Pause, RotateCcw, Clock, PlusCircle, LogOut, Lock, Unlock, Users } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

// ============================================
// IMPORTANT: ADD YOUR GOOGLE APPS SCRIPT URL HERE
// (Never put the teacher password in this file.)
// ============================================
const API_URL = "https://script.google.com/macros/s/AKfycbwAp5u6FZJYjblk9qso0l7IVrLpCDe7SZS-EEjni39jvA7uvBnyKc6vxARpQi2PTxE1/exec";
// Example: "https://script.google.com/macros/s/AKfycby.../exec"

// ============================================
// STUDENT APP URL (used for the QR codes)
// ============================================
const STUDENT_APP_URL = "https://student.mrrafales.com/";

// Opens the student app with the question already loaded
const getStudentLink = (code) => {
  const url = new URL(STUDENT_APP_URL);
  url.searchParams.set('code', code);
  return url.toString();
};

const WORKSHOPS = ['A', 'B'];

const COUNT_REFRESH_MS = 10000; // How often the board checks for new answers

// Puts each student's latest answer first, followed by their earlier ones.
// Same name (ignoring capitals and extra spaces) + same workshop = same student.
const groupByStudent = (responses) => {
  const groups = new Map();
  responses.forEach(r => {
    const name = r.studentName.trim().toLowerCase().replace(/\s+/g, ' ');
    const key = `${r.workshop || ''}|${name}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).unshift(r); // The sheet is in the order answers arrived
  });
  return [...groups.values()];
};

// The password is kept only until this browser tab is closed.
const PASSWORD_KEY = 'teacherPassword';

const CONNECTION_ERROR = 'Could not reach the server. Please check your internet connection and try again.';

const callApi = async (action, password, data) => {
  const response = await fetch(API_URL, {
    method: 'POST',
    body: JSON.stringify({ ...data, action, password })
  });
  return response.json();
};

export default function TeacherDashboard() {
  // Sign-in state
  const [password, setPassword] = useState(() => sessionStorage.getItem(PASSWORD_KEY) || '');
  const [passwordInput, setPasswordInput] = useState('');
  const [signInError, setSignInError] = useState('');

  const [questions, setQuestions] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newQuestion, setNewQuestion] = useState('');
  const [error, setError] = useState('');
  const [copiedCode, setCopiedCode] = useState('');
  const [selectedQuestion, setSelectedQuestion] = useState(null);
  const [responses, setResponses] = useState([]);
  const [responsesError, setResponsesError] = useState('');
  const [workshopFilter, setWorkshopFilter] = useState('All');
  const [loading, setLoading] = useState(false);
  const [loadingResponses, setLoadingResponses] = useState(false);
  const [displayMode, setDisplayMode] = useState(null); // For board display
  const latestResponsesRequest = useRef(0);
  const [boardCount, setBoardCount] = useState(null); // Live count on the board

  // Timer state
  const [timerMinutes, setTimerMinutes] = useState(2); // Default for every question
  const [customMinutes, setCustomMinutes] = useState({}); // Per-question overrides, by code
  const [timeRemaining, setTimeRemaining] = useState(null); // Seconds remaining
  const [timerRunning, setTimerRunning] = useState(false);

  // Load questions on mount if already signed in
  useEffect(() => {
    if (password) {
      loadQuestions();
    }
  }, []);

  // Timer countdown effect
  useEffect(() => {
    if (timerRunning && timeRemaining > 0) {
      const interval = setInterval(() => {
        setTimeRemaining(prev => {
          if (prev <= 1) {
            setTimerRunning(false);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      
      return () => clearInterval(interval);
    }
  }, [timerRunning, timeRemaining]);

  // Keep the answer count current while a question is on the board
  useEffect(() => {
    setBoardCount(null);
    if (!displayMode) return;

    let stopped = false;
    let timeout;
    const refresh = async () => {
      if (!document.hidden) {
        try {
          const data = await callApi('getResponseCount', password, { code: displayMode.id });
          if (stopped) return;
          if (data.success) {
            setBoardCount(data);
          } else if (handleRejectedPassword(data)) {
            return;
          }
        } catch (err) {
          // Keep showing the last count and try again shortly
          console.error('Error loading response count:', err);
        }
      }
      if (!stopped) timeout = setTimeout(refresh, COUNT_REFRESH_MS);
    };
    refresh();

    return () => {
      stopped = true;
      clearTimeout(timeout);
    };
  }, [displayMode?.id]);

  const signOut = (message = '') => {
    sessionStorage.removeItem(PASSWORD_KEY);
    latestResponsesRequest.current += 1; // Ignore any reply still on its way
    setPassword('');
    setPasswordInput('');
    setSignInError(message);
    setQuestions([]);
    setResponses([]);
    setSelectedQuestion(null);
    setShowForm(false);
    setDisplayMode(null);
    setTimerRunning(false);
    setError('');
  };

  // Returns true if the server rejected the saved password
  const handleRejectedPassword = (data) => {
    if (data.code !== 'unauthorized') return false;
    signOut('Please sign in again.');
    return true;
  };

  const handleSignIn = async (e) => {
    e.preventDefault();
    if (!passwordInput) {
      setSignInError('Please enter the teacher password.');
      return;
    }

    setLoading(true);
    setSignInError('');
    try {
      const data = await callApi('getQuestions', passwordInput);

      if (data.success) {
        sessionStorage.setItem(PASSWORD_KEY, passwordInput);
        setPassword(passwordInput);
        setPasswordInput('');
        setQuestions(data.questions);
      } else {
        setSignInError(data.error || 'Could not sign in. Please try again.');
      }
    } catch (err) {
      console.error('Error signing in:', err);
      setSignInError(CONNECTION_ERROR);
    } finally {
      setLoading(false);
    }
  };

  const loadQuestions = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await callApi('getQuestions', password);
      
      if (data.success) {
        setQuestions(data.questions);
      } else if (!handleRejectedPassword(data)) {
        setError(data.error || 'Failed to load questions');
      }
    } catch (err) {
      console.error('Error loading questions:', err);
      setError(CONNECTION_ERROR);
    } finally {
      setLoading(false);
    }
  };

  const loadResponses = async (code) => {
    // Only the newest request may update the screen, so a slow reply for one
    // question can't appear under another.
    const requestId = ++latestResponsesRequest.current;
    const isCurrent = () => requestId === latestResponsesRequest.current;

    setLoadingResponses(true);
    setResponsesError('');
    try {
      const data = await callApi('getResponses', password, { code });
      if (!isCurrent()) return;
      
      if (data.success) {
        setResponses(data.responses);
        setQuestions(prev => prev.map(q =>
          q.id === code ? { ...q, responseCount: data.responses.length } : q
        ));
      } else if (!handleRejectedPassword(data)) {
        setResponsesError(data.error || 'Failed to load responses');
      }
    } catch (err) {
      console.error('Error loading responses:', err);
      if (isCurrent()) setResponsesError(CONNECTION_ERROR);
    } finally {
      if (isCurrent()) setLoadingResponses(false);
    }
  };

  const generateRandomCode = () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  };

  const handleAutoGenerateCode = () => {
    let code;
    do {
      code = generateRandomCode();
    } while (questions.some(q => q.id === code));
    setNewCode(code);
  };

  const handleCreateQuestion = async () => {
    if (!newCode.trim() || !newQuestion.trim()) {
      setError('Please enter both a code and a question.');
      return;
    }

    const upperCode = newCode.toUpperCase().trim();

    if (questions.some(q => q.id === upperCode)) {
      setError('This code already exists. Please use a different code.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const data = await callApi('createQuestion', password, {
        code: upperCode,
        question: newQuestion.trim()
      });

      if (data.success) {
        setQuestions(prev => [...prev, data.question]);
        setNewCode('');
        setNewQuestion('');
        setShowForm(false);
      } else if (!handleRejectedPassword(data)) {
        setError(data.error || 'Failed to create question');
      }
    } catch (err) {
      console.error('Error creating question:', err);
      setError(CONNECTION_ERROR);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteQuestion = async (codeToDelete) => {
    if (!confirm('Are you sure you want to delete this question and all its responses?')) {
      return;
    }

    setLoading(true);
    setError('');
    try {
      const data = await callApi('deleteQuestion', password, { code: codeToDelete });

      if (data.success) {
        setQuestions(prev => prev.filter(q => q.id !== codeToDelete));
      } else if (!handleRejectedPassword(data)) {
        setError(data.error || 'Failed to delete question');
      }
    } catch (err) {
      console.error('Error deleting question:', err);
      setError(CONNECTION_ERROR);
    } finally {
      setLoading(false);
    }
  };

  const handleSetOpen = async (code, isOpen) => {
    setLoading(true);
    setError('');
    try {
      const data = await callApi('setQuestionOpen', password, { code, isOpen });

      if (data.success) {
        setQuestions(prev => prev.map(q => q.id === code ? { ...q, isOpen: data.isOpen } : q));
      } else if (!handleRejectedPassword(data)) {
        setError(data.error || 'Failed to update question');
      }
    } catch (err) {
      console.error('Error updating question:', err);
      setError(CONNECTION_ERROR);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(''), 2000);
    } catch (err) {
      console.error('Error copying code:', err);
      setError(`Could not copy automatically. The code is ${code}.`);
    }
  };

  const handleViewResponses = (question) => {
    setSelectedQuestion(question);
    setWorkshopFilter('All');
    setResponses([]);
    loadResponses(question.id);
  };

  const handleBackToQuestions = () => {
    latestResponsesRequest.current += 1; // Ignore any reply still on its way
    setLoadingResponses(false);
    setSelectedQuestion(null);
    setResponses([]);
    setResponsesError('');
  };

  // A question's own timer if one was typed in, otherwise the default
  const getMinutes = (code) => {
    const minutes = parseInt(customMinutes[code], 10);
    return minutes ? Math.max(1, Math.min(60, minutes)) : timerMinutes;
  };

  const setQuestionMinutes = (code, value) => {
    setCustomMinutes(prev => ({ ...prev, [code]: value }));
  };

  const clearQuestionMinutes = (code) => {
    setCustomMinutes(prev => {
      const next = { ...prev };
      delete next[code];
      return next;
    });
  };

  // Tidy up when leaving the box: blank goes back to the default
  const handleMinutesBlur = (code) => {
    if (customMinutes[code] === undefined) return;
    if (parseInt(customMinutes[code], 10)) {
      setQuestionMinutes(code, String(getMinutes(code)));
    } else {
      clearQuestionMinutes(code);
    }
  };

  const handleDisplayOnBoard = (question) => {
    setError('');
    setDisplayMode(question);
    setTimeRemaining(getMinutes(question.id) * 60); // Convert minutes to seconds
    setTimerRunning(false); // Don't start automatically
  };

  const handleExitDisplay = () => {
    setDisplayMode(null);
    setTimerRunning(false);
    setTimeRemaining(null);
  };

  const handleStartTimer = () => {
    if (timeRemaining > 0) {
      setTimerRunning(true);
    }
  };

  const handlePauseTimer = () => {
    setTimerRunning(false);
  };

  const handleResetTimer = () => {
    setTimeRemaining(getMinutes(displayMode.id) * 60);
    setTimerRunning(false);
  };

  const handleAddTime = (minutes) => {
    setTimeRemaining(prev => prev + (minutes * 60));
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Board Display Mode - Full screen for projector
  if (displayMode) {
    const isTimerLow = timeRemaining <= 60; // Last minute warning
    const isTimerVeryLow = timeRemaining <= 10; // Final countdown
    const isOpen = questions.find(q => q.id === displayMode.id)?.isOpen !== false;
    
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-600 to-purple-700 p-8 flex flex-col">
        {/* Top Bar with Exit and Timer Controls */}
        <div className="flex justify-between items-start mb-4">
          <button
            onClick={handleExitDisplay}
            className="bg-white text-gray-700 px-4 py-2 rounded-lg shadow-lg hover:bg-gray-100 transition-colors flex items-center gap-2"
          >
            <X size={20} />
            Exit Display
          </button>

          {/* Live answer count and open/close */}
          <div className="bg-white rounded-lg shadow-lg p-4 flex items-center gap-4">
            <Users size={24} className="text-indigo-600" />
            <div aria-label="Students answered">
              <div className="text-2xl font-bold text-gray-800">
                {boardCount ? boardCount.total : '–'} answered
              </div>
              {boardCount && (
                <div className="text-sm text-gray-500">
                  {WORKSHOPS.map(w => `Workshop ${w}: ${boardCount.byWorkshop[w]}`).join(' · ')}
                </div>
              )}
            </div>
            <button
              onClick={() => handleSetOpen(displayMode.id, !isOpen)}
              disabled={loading}
              className={`px-4 py-2 rounded-lg font-medium text-white transition-colors flex items-center gap-2 disabled:opacity-50 ${isOpen ? 'bg-red-500 hover:bg-red-600' : 'bg-green-600 hover:bg-green-700'}`}
            >
              {isOpen ? <Lock size={18} /> : <Unlock size={18} />}
              {isOpen ? 'Close Question' : 'Reopen Question'}
            </button>
          </div>
          
          {/* Timer Controls */}
          <div className="bg-white rounded-lg shadow-lg p-4 flex items-center gap-3">
            <Clock size={24} className="text-indigo-600" />
            <div className={`text-4xl font-mono font-bold ${isTimerVeryLow ? 'text-red-600 animate-pulse' : isTimerLow ? 'text-orange-500' : 'text-gray-800'}`}>
              {formatTime(timeRemaining)}
            </div>
            <div className="flex gap-2 ml-2">
              {!timerRunning ? (
                <button
                  onClick={handleStartTimer}
                  className="bg-green-500 text-white p-2 rounded-lg hover:bg-green-600 transition-colors"
                  title="Start Timer"
                >
                  <Play size={20} />
                </button>
              ) : (
                <button
                  onClick={handlePauseTimer}
                  className="bg-yellow-500 text-white p-2 rounded-lg hover:bg-yellow-600 transition-colors"
                  title="Pause Timer"
                >
                  <Pause size={20} />
                </button>
              )}
              <button
                onClick={handleResetTimer}
                className="bg-blue-500 text-white p-2 rounded-lg hover:bg-blue-600 transition-colors"
                title="Reset Timer"
              >
                <RotateCcw size={20} />
              </button>
              <button
                onClick={() => handleAddTime(1)}
                className="bg-indigo-500 text-white p-2 rounded-lg hover:bg-indigo-600 transition-colors"
                title="Add 1 Minute"
              >
                <PlusCircle size={20} />
              </button>
            </div>
          </div>
        </div>
        
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-center">
            {error}
          </div>
        )}
        {!isOpen && (
          <div className="bg-yellow-100 text-yellow-900 px-4 py-3 rounded-lg text-center text-xl font-bold">
            This question is closed
          </div>
        )}

        {/* Main Content */}
        <div className="flex-1 flex items-center justify-center">
          <div className="max-w-6xl w-full bg-white rounded-2xl shadow-2xl p-12">
            <div className="grid md:grid-cols-3 gap-8 items-center">
              {/* Left: QR Code */}
              <div className="flex flex-col items-center justify-center">
                <div className="mb-4">
                  <div className="text-gray-500 text-lg mb-2 uppercase tracking-wider text-center">Scan to Access</div>
                  <div className="bg-white p-4 rounded-xl shadow-lg border-4 border-indigo-500">
                    <QRCodeSVG
                      value={getStudentLink(displayMode.id)}
                      size={256}
                      includeMargin
                      role="img"
                      aria-label="QR code that opens this question"
                    />
                  </div>
                </div>
                <div className="text-gray-600 text-center text-sm mt-2">
                  or visit: {STUDENT_APP_URL.replace('https://', '').replace('http://', '')}
                </div>
              </div>
              
              {/* Middle & Right: Code and Question */}
              <div className="md:col-span-2">
                <div className="mb-8">
                  <div className="text-gray-500 text-xl mb-3 uppercase tracking-wider">Question Code</div>
                  <div className="bg-gradient-to-r from-indigo-500 to-purple-600 text-white px-8 py-6 rounded-xl inline-block">
                    <div className="font-mono font-bold text-6xl tracking-widest">
                      {displayMode.id}
                    </div>
                  </div>
                </div>
                
                <div className="border-t-2 border-gray-200 pt-8">
                  <div className="text-gray-500 text-xl mb-4 uppercase tracking-wider">Question</div>
                  <div className="text-gray-800 text-3xl leading-relaxed font-medium">
                    {displayMode.question}
                  </div>
                </div>
              </div>
            </div>
            
            <div className="mt-8 pt-8 border-t-2 border-gray-200 text-center">
              <div className="text-gray-500 text-lg">
                <span className="font-bold text-indigo-600">Instructions:</span> Scan the QR code to open this question, or go to the app and enter code <span className="font-mono font-bold text-2xl text-indigo-600">{displayMode.id}</span>
              </div>
            </div>
          </div>
        </div>
        
        {/* Timer Warning Messages */}
        {isTimerVeryLow && timeRemaining > 0 && (
          <div className="fixed bottom-8 left-1/2 transform -translate-x-1/2 bg-red-600 text-white px-8 py-4 rounded-lg shadow-2xl text-2xl font-bold animate-pulse">
            ⚠️ {timeRemaining} seconds remaining!
          </div>
        )}
        {timeRemaining === 0 && (
          <div className="fixed bottom-8 left-1/2 transform -translate-x-1/2 bg-red-600 text-white px-8 py-4 rounded-lg shadow-2xl text-2xl font-bold flex items-center gap-6">
            ⏰ Time's Up!
            {isOpen && (
              <button
                onClick={() => handleSetOpen(displayMode.id, false)}
                disabled={loading}
                className="bg-white text-red-600 px-4 py-2 rounded-lg text-lg hover:bg-red-50 transition-colors disabled:opacity-50"
              >
                Stop Accepting Answers
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // Show setup message if API URL not configured
  if (API_URL === "YOUR_GOOGLE_APPS_SCRIPT_URL_HERE" || STUDENT_APP_URL === "YOUR_STUDENT_APP_URL_HERE") {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 to-pink-100 p-4 flex items-center justify-center">
        <div className="max-w-2xl bg-white rounded-lg shadow-lg p-8">
          <h1 className="text-2xl font-bold text-red-600 mb-4">Setup Required</h1>
          <p className="text-gray-700 mb-4">
            The following configurations need to be set in your app:
          </p>
          <ul className="list-disc list-inside space-y-2 text-gray-700 mb-4">
            {API_URL === "YOUR_GOOGLE_APPS_SCRIPT_URL_HERE" && (
              <li>Google Sheets API URL (API_URL)</li>
            )}
            {STUDENT_APP_URL === "YOUR_STUDENT_APP_URL_HERE" && (
              <li>Student App URL (STUDENT_APP_URL) - needed for QR code generation</li>
            )}
          </ul>
          <p className="text-sm text-gray-600">
            Update these variables in <code className="bg-gray-100 px-2 py-1 rounded">src/App.jsx</code>
          </p>
        </div>
      </div>
    );
  }

  // Sign-in screen
  if (!password) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 to-pink-100 p-4 flex items-center justify-center">
        <form onSubmit={handleSignIn} className="w-full max-w-md bg-white rounded-lg shadow-lg p-8 space-y-4">
          <h1 className="text-3xl font-bold text-center text-purple-600">Teacher Dashboard</h1>
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">
              Teacher password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
              disabled={loading}
            />
          </div>
          {signInError && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
              {signInError}
            </div>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-purple-600 text-white py-3 rounded-lg font-medium hover:bg-purple-700 transition-colors disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>
      </div>
    );
  }

  // Response Viewer
  if (selectedQuestion) {
    const shownResponses = workshopFilter === 'All'
      ? responses
      : responses.filter(r => r.workshop === workshopFilter);
    const studentCount = groupByStudent(responses).length;

    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 to-pink-100 p-4">
        <div className="max-w-4xl mx-auto pt-8">
          <div className="bg-white rounded-lg shadow-lg p-8">
            <div className="flex items-center justify-between mb-6">
              <button
                onClick={handleBackToQuestions}
                className="text-purple-600 hover:text-purple-700 font-medium flex items-center gap-2"
              >
                ← Back to Questions
              </button>
              <button
                onClick={() => loadResponses(selectedQuestion.id)}
                disabled={loadingResponses}
                className="text-gray-600 hover:text-gray-800 flex items-center gap-2"
                title="Refresh responses"
              >
                <RefreshCw size={18} className={loadingResponses ? 'animate-spin' : ''} />
                Refresh
              </button>
            </div>

            <div className="mb-6 p-6 bg-purple-50 rounded-lg">
              <div className="flex items-center gap-3 mb-3">
                <span className="bg-purple-100 text-purple-700 px-3 py-1 rounded-md font-mono font-bold">
                  {selectedQuestion.id}
                </span>
                <span className="text-sm text-gray-500">
                  {loadingResponses || responsesError ? "" : `${responses.length} response${responses.length !== 1 ? "s" : ""}${studentCount < responses.length ? ` from ${studentCount} student${studentCount !== 1 ? "s" : ""}` : ""}`}
                </span>
              </div>
              <p className="text-lg text-gray-800">{selectedQuestion.question}</p>
            </div>

            <h2 className="text-xl font-bold text-gray-800 mb-4">Student Responses</h2>

            {!loadingResponses && !responsesError && responses.length > 0 && (
              <div className="flex gap-2 mb-4" role="group" aria-label="Filter by workshop">
                {['All', ...WORKSHOPS].map((w) => (
                  <button
                    key={w}
                    onClick={() => setWorkshopFilter(w)}
                    aria-pressed={workshopFilter === w}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${workshopFilter === w ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                  >
                    {w === 'All' ? 'All' : `Workshop ${w}`} ({w === 'All' ? responses.length : responses.filter(r => r.workshop === w).length})
                  </button>
                ))}
              </div>
            )}

            {loadingResponses ? (
              <div className="text-center py-12">
                <Loader size={48} className="animate-spin text-purple-600 mx-auto" />
                <p className="text-gray-600 mt-4">Loading responses...</p>
              </div>
            ) : responsesError ? (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
                {responsesError}
              </div>
            ) : responses.length === 0 ? (
              <div className="text-center py-12 text-gray-500">
                <p>No responses yet. Share code <span className="font-mono font-bold">{selectedQuestion.id}</span> with your students.</p>
              </div>
            ) : shownResponses.length === 0 ? (
              <div className="text-center py-12 text-gray-500">
                <p>No responses from Workshop {workshopFilter} yet.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {groupByStudent(shownResponses).flatMap((answers, group) => answers.map((response, index) => (
                  <div
                    key={`${group}-${index}`}
                    className={`border border-gray-200 rounded-lg p-5 hover:shadow-md transition-shadow ${index > 0 ? 'ml-8 opacity-70' : ''}`}
                  >
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <h3 className="font-semibold text-gray-800 text-lg">
                          {response.studentName}
                        </h3>
                        <p className="text-xs text-gray-400">
                          {new Date(response.timestamp).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {answers.length > 1 && (
                          <span className={`px-3 py-1 rounded-md text-xs font-medium ${index === 0 ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-600'}`}>
                            {index === 0 ? `Latest of ${answers.length}` : 'Earlier answer'}
                          </span>
                        )}
                        <span className="bg-green-100 text-green-700 px-3 py-1 rounded-md text-xs font-medium">
                        {response.workshop ? `Workshop ${response.workshop}` : 'No workshop'}
                      </span>
                      </div>
                    </div>
                    <div className="bg-gray-50 rounded-lg p-4">
                      <p className="text-gray-700 whitespace-pre-wrap">{response.answer}</p>
                    </div>
                  </div>
                )))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Main Teacher Dashboard
  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 to-pink-100 p-4">
      <div className="max-w-4xl mx-auto pt-8">
        <div className="bg-white rounded-lg shadow-lg p-8">
          <div className="flex justify-between items-center mb-8">
            <div className="flex items-center gap-4">
              <h1 className="text-3xl font-bold text-purple-600">
                Teacher Dashboard
              </h1>
              <button
                onClick={loadQuestions}
                disabled={loading}
                className="text-gray-600 hover:text-gray-800"
                title="Refresh questions"
              >
                <RefreshCw size={20} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
            <div className="flex items-center gap-3">
              {/* Timer Duration Selector */}
              <div className="flex items-center gap-2 bg-indigo-50 px-4 py-2 rounded-lg border border-indigo-200">
                <Clock size={20} className="text-indigo-600" />
                <label className="text-sm font-medium text-gray-700">Timer:</label>
                <select
                  value={timerMinutes}
                  onChange={(e) => setTimerMinutes(Number(e.target.value))}
                  className="bg-white border border-gray-300 rounded px-2 py-1 text-sm font-medium focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                >
                  <option value={1}>1 min</option>
                  <option value={2}>2 min</option>
                  <option value={3}>3 min</option>
                  <option value={5}>5 min</option>
                  <option value={10}>10 min</option>
                  <option value={15}>15 min</option>
                  <option value={20}>20 min</option>
                  <option value={30}>30 min</option>
                </select>
              </div>
              <button
                onClick={() => {
                  setError("");
                  setShowForm(!showForm);
                }}
                disabled={loading}
                className="bg-purple-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-purple-700 transition-colors flex items-center gap-2 disabled:opacity-50"
              >
                <Plus size={20} />
                New Question
              </button>
              <button
                onClick={() => signOut()}
                disabled={loading}
                className="text-gray-600 hover:text-gray-800 disabled:opacity-50"
                title="Sign out"
              >
                <LogOut size={20} />
              </button>
            </div>
          </div>

          {error && !showForm && (
            <div className="mb-6 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
              {error}
            </div>
          )}

          {showForm && (
            <div className="mb-8 p-6 bg-purple-50 rounded-lg border-2 border-purple-200">
              <h2 className="text-xl font-bold text-gray-800 mb-4">Create New Question</h2>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Question Code
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newCode}
                      onChange={(e) => setNewCode(e.target.value)}
                      placeholder="e.g., MATH03"
                      className="flex-1 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent uppercase"
                      maxLength={10}
                      disabled={loading}
                    />
                    <button
                      onClick={handleAutoGenerateCode}
                      disabled={loading}
                      className="px-4 py-3 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      Auto-Generate
                    </button>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    Students will use this code to access the question
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Question
                  </label>
                  <textarea
                    value={newQuestion}
                    onChange={(e) => setNewQuestion(e.target.value)}
                    placeholder="Enter your question here..."
                    maxLength={5000}
                    rows={4}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none"
                    disabled={loading}
                  />
                </div>

                {error && (
                  <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
                    {error}
                  </div>
                )}

                <div className="flex gap-3">
                  <button
                    onClick={handleCreateQuestion}
                    disabled={loading}
                    className="flex-1 bg-purple-600 text-white py-3 rounded-lg font-medium hover:bg-purple-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <>
                        <Loader size={20} className="animate-spin" />
                        Creating...
                      </>
                    ) : (
                      'Create Question'
                    )}
                  </button>
                  <button
                    onClick={() => {
                      setShowForm(false);
                      setNewCode('');
                      setNewQuestion('');
                      setError('');
                    }}
                    disabled={loading}
                    className="px-6 bg-gray-200 text-gray-700 py-3 rounded-lg font-medium hover:bg-gray-300 transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          <div>
            <h2 className="text-xl font-bold text-gray-800 mb-4">
              Your Questions ({questions.length})
            </h2>

            {loading && questions.length === 0 ? (
              <div className="text-center py-12">
                <Loader size={48} className="animate-spin text-purple-600 mx-auto" />
                <p className="text-gray-600 mt-4">Loading questions...</p>
              </div>
            ) : questions.length === 0 ? (
              <div className="text-center py-12 text-gray-500">
                <p className="mb-4">No questions yet.</p>
                <button
                  onClick={() => setShowForm(true)}
                  className="text-purple-600 hover:text-purple-700 font-medium"
                >
                  Create your first question →
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {questions.map((q) => (
                  <div
                    key={q.id}
                    className="border border-gray-200 rounded-lg p-5 hover:shadow-md transition-shadow"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <span className="bg-purple-100 text-purple-700 px-3 py-1 rounded-md font-mono font-bold text-sm">
                            {q.id}
                          </span>
                          {q.isOpen === false && (
                            <span className="bg-yellow-100 text-yellow-900 px-3 py-1 rounded-md text-xs font-medium">
                              Closed
                            </span>
                          )}
                          <button
                            onClick={() => handleCopyCode(q.id)}
                            className="text-gray-400 hover:text-purple-600 transition-colors"
                            title="Copy code"
                          >
                            {copiedCode === q.id ? (
                              <CheckCircle size={18} className="text-green-500" />
                            ) : (
                              <Copy size={18} />
                            )}
                          </button>
                        </div>
                        <p className="text-gray-800 text-lg mb-3">{q.question}</p>
                        <p className="text-xs text-gray-400 mb-3">
                          Created {new Date(q.createdAt).toLocaleString()} · {q.responseCount} response{q.responseCount !== 1 ? "s" : ""}
                        </p>
                        <div className="flex gap-2 items-center mb-3">
                          <Clock size={16} className="text-gray-500" />
                          <input
                            type="number"
                            min="1"
                            max="60"
                            value={customMinutes[q.id] ?? timerMinutes}
                            onChange={(e) => setQuestionMinutes(q.id, e.target.value)}
                            onBlur={() => handleMinutesBlur(q.id)}
                            aria-label={`Timer minutes for ${q.id}`}
                            className="w-16 px-2 py-1 border border-gray-300 rounded text-sm"
                          />
                          <span className="text-sm text-gray-600">minutes</span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleViewResponses(q)}
                            className="bg-purple-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-purple-700 transition-colors"
                          >
                            View Responses
                          </button>
                          <button
                            onClick={() => handleDisplayOnBoard(q)}
                            className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors flex items-center gap-2"
                          >
                            <Monitor size={16} />
                            Display on Board
                          </button>
                          <button
                            onClick={() => handleSetOpen(q.id, q.isOpen === false)}
                            disabled={loading}
                            className="bg-gray-100 text-gray-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-200 transition-colors flex items-center gap-2 disabled:opacity-50"
                          >
                            {q.isOpen === false ? <Unlock size={16} /> : <Lock size={16} />}
                            {q.isOpen === false ? 'Reopen' : 'Close'}
                          </button>
                        </div>
                      </div>
                      <button
                        onClick={() => handleDeleteQuestion(q.id)}
                        disabled={loading}
                        className="text-red-400 hover:text-red-600 transition-colors p-2 disabled:opacity-50"
                        title="Delete question"
                      >
                        <Trash2 size={20} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
