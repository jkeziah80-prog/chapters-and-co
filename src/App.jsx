import { useEffect, useMemo, useRef, useState } from 'react'

const icons = {
  book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z" /><path d="M4 5.5v13A2.5 2.5 0 0 1 6.5 16H20" /><path d="M8 7h8M8 10h8" /></>,
  home: <><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" /></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></>,
  chart: <><path d="M4 19V5M4 19h17" /><path d="m7 15 3.3-4 3 2 5-6" /><path d="M16 7h2.3v2.3" /></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  chevron: <path d="m9 18 6-6-6-6" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
  send: <><path d="m21 3-7.4 18-3.8-7.8L2 9.4z" /><path d="M21 3 9.8 13.2" /></>,
  close: <><path d="m6 6 12 12M18 6 6 18" /></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  chevrondown: <path d="m6 9 6 6 6-6" />,
  filter: <><path d="M4 6h16M7 12h10m-7 6h4" /><circle cx="8" cy="6" r="1" /><circle cx="15" cy="12" r="1" /></>,
}

function Icon({ name, size = 18, className = '' }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>
}

function initialsFor(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || 'LC'
}

function Brand({ light = false }) {
  return <div className={`brand-lockup ${light ? 'brand-light' : ''}`}>
    <span className="brand-mark"><Icon name="book" size={21} /></span>
    <span className="brand-name">chapter<span>&amp;</span>co.</span>
  </div>
}

function Cover({ cover, mark, small = false }) {
  return <div className={`book-cover ${cover} ${small ? 'book-cover-small' : ''}`} aria-hidden="true">
    <span className="cover-line" />
    <span className="cover-mark">{mark}</span>
    <span className="cover-line cover-line-bottom" />
  </div>
}

function Welcome({ onEnter }) {
  const [role, setRole] = useState('member')
  const [name, setName] = useState('')
  const [memberNumber, setMemberNumber] = useState('')
  const [password, setPassword] = useState('')
  const [librarianToken, setLibrarianToken] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setFormError('')
    if (role === 'librarian') {
      if (!librarianToken.trim()) {
        setFormError('Enter the librarian API token to use protected borrowing history.')
        return
      }
      onEnter(role, name.trim() || 'Alex Morgan', librarianToken.trim())
      return
    }

    if (!memberNumber.trim() || !password) {
      setFormError('Enter your member number and password to continue.')
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch('/api/member/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ memberNumber: memberNumber.trim(), password }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error?.message || 'Member sign-in failed.')
      setPassword('')
      onEnter('member', payload.data.member, '')
    } catch (requestError) {
      setFormError(requestError.message || 'Member sign-in is unavailable right now.')
    } finally {
      setSubmitting(false)
    }
  }

  return <div className="welcome-page min-h-screen">
    <header className="welcome-topbar"><Brand /><span className="topbar-note">A little more room to wonder.</span></header>
    <main className="welcome-layout">
      <section className="welcome-copy">
        <div className="eyebrow"><span className="eyebrow-dot" /> YOUR LIBRARY, REIMAGINED</div>
        <h1>Every story<br />starts <em>somewhere.</em></h1>
        <p className="welcome-lede">A calmer way to keep track of the books you love, find your next read, and feel at home in your library.</p>
        <div className="welcome-proof">
          <div className="proof-avatars"><span>MC</span><span>JL</span><span>PS</span><span>EK</span></div>
          <div><div className="proof-stars">?????</div><p>A welcoming place for curious minds.</p></div>
        </div>
        <div className="welcome-decoration" aria-hidden="true">
          <div className="deco-sun" /><div className="deco-book deco-book-one" /><div className="deco-book deco-book-two" /><div className="deco-book deco-book-three" /><span className="deco-caption">READ ? RETURN ? REPEAT</span>
        </div>
      </section>
      <section className="welcome-form-wrap">
        <form className="login-card" onSubmit={submit}>
          <div className="form-heading"><span className="form-icon"><Icon name="spark" size={19} /></span><span className="eyebrow">YOUR READING ROOM</span></div>
          <h2>Welcome back.</h2>
          <p className="form-subtitle">Choose your space to get started.</p>
          <div className="role-options" role="group" aria-label="Choose dashboard">
            <button type="button" onClick={() => { setRole('member'); setFormError('') }} className={'role-option ' + (role === 'member' ? 'role-selected' : '')}>
              <span className="role-icon role-member"><Icon name="book" size={19} /></span><span className="role-copy"><strong>I'm a member</strong><small>My books &amp; reading life</small></span><span className="radio-dot" />
            </button>
            <button type="button" onClick={() => { setRole('librarian'); setFormError('') }} className={'role-option ' + (role === 'librarian' ? 'role-selected' : '')}>
              <span className="role-icon role-librarian"><Icon name="chart" size={19} /></span><span className="role-copy"><strong>I'm a librarian</strong><small>Library operations &amp; insights</small></span><span className="radio-dot" />
            </button>
          </div>
          {role === 'member' ? <>
            <label className="field-label" htmlFor="member-number">Member number</label>
            <input id="member-number" className="text-input" value={memberNumber} onChange={(event) => { setMemberNumber(event.target.value); setFormError('') }} autoComplete="username" placeholder="Enter your member number" disabled={submitting} />
            <label className="field-label" htmlFor="member-password">Password</label>
            <input id="member-password" className="text-input" type="password" value={password} onChange={(event) => { setPassword(event.target.value); setFormError('') }} autoComplete="current-password" placeholder="Enter your password" disabled={submitting} />
          </> : <>
            <label className="field-label" htmlFor="display-name">Your name <span>(optional)</span></label>
            <input id="display-name" className="text-input" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Alex Morgan" />
            <label className="field-label" htmlFor="librarian-token">Librarian API token</label>
            <input id="librarian-token" className="text-input" type="password" autoComplete="off" value={librarianToken} onChange={(event) => { setLibrarianToken(event.target.value); setFormError('') }} placeholder="Enter the server-configured token" />
            <small className="chat-disclaimer">Required for protected librarian tools.</small>
          </>}
          {formError && <p className="assistant-error" role="alert">{formError}</p>}
          <button className="primary-button login-button" type="submit" disabled={submitting}>{submitting ? 'Signing in?' : 'Enter your library'} <Icon name="arrow" size={18} /></button>
          <div className="demo-note"><span className="demo-dot" /> {role === 'member' ? 'Member details are verified securely.' : 'Librarian tools use the configured server token.'}</div>
        </form>
        <p className="login-footnote">A thoughtful space for readers and the people who bring them together.</p>
      </section>
    </main>
  </div>
}

const memberNav = [
  { id: 'overview', label: 'Overview', icon: 'home' },
  { id: 'catalog', label: 'Explore books', icon: 'search' },
  { id: 'loans', label: 'My borrowing', icon: 'clock' },
  { id: 'assistant', label: 'Reading assistant', icon: 'spark' },
]

const librarianNav = [
  { id: 'overview', label: 'Overview', icon: 'home' },
  { id: 'catalog', label: 'Book collection', icon: 'book' },
  { id: 'members', label: 'Members', icon: 'users' },
  { id: 'loans', label: 'Borrowing activity', icon: 'clock', badge: '3' },
  { id: 'assistant', label: 'Library assistant', icon: 'spark' },
]

function Sidebar({ role, name, member, active, onNavigate, onExit, mobileOpen, onClose }) {
  const items = role === 'member' ? memberNav : librarianNav
  const person = role === 'member' ? { name, detail: member?.memberNumber || 'Member', initials: initialsFor(name), color: 'avatar-sage' } : { name, detail: 'Head librarian', initials: initialsFor(name), color: 'avatar-peach' }

  return <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
    <div className="sidebar-top"><Brand light /><button className="sidebar-close" onClick={onClose} aria-label="Close navigation"><Icon name="close" /></button></div>
    <div className="workspace-pill"><span className="workspace-mark"><Icon name={role === 'member' ? 'book' : 'users'} size={15} /></span><span><small>YOUR SPACE</small><strong>{role === 'member' ? 'Member room' : 'Library desk'}</strong></span><Icon name="chevrondown" size={15} className="workspace-chevron" /></div>
    <p className="side-label">MENU</p>
    <nav className="side-nav" aria-label="Main navigation">
      {items.map((item) => <button key={item.id} onClick={() => { onNavigate(item.id); onClose() }} className={`nav-item ${active === item.id ? 'nav-active' : ''}`} aria-current={active === item.id ? 'page' : undefined}>
        <Icon name={item.icon} size={18} /><span>{item.label}</span>{item.badge && <small>{item.badge}</small>}
      </button>)}
    </nav>
    <div className="sidebar-promo"><span className="promo-spark"><Icon name="spark" size={17} /></span><p>Good stories<br />find their people.</p><span className="promo-foot">ONE PAGE AT A TIME</span></div>
    <div className="sidebar-person"><div className={`avatar ${person.color}`}>{person.initials}</div><div className="person-copy"><strong>{person.name}</strong><span>{person.detail}</span></div><button className="person-menu" onClick={onExit} title="Sign out" aria-label="Back to welcome screen"><Icon name="chevrondown" size={16} /></button></div>
  </aside>
}

function Topbar({ role, name, onMenu, query, setQuery, onNavigate }) {
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  return <header className="topbar">
    <button className="mobile-menu" onClick={onMenu} aria-label="Open navigation"><Icon name="menu" /></button>
    <div className="topbar-search"><Icon name="search" size={18} /><input aria-label="Search books" value={query} onChange={(event) => { setQuery(event.target.value); if (event.target.value) onNavigate('catalog') }} placeholder="Search books, authors, genres..." /><kbd>⌘ K</kbd></div>
    <div className="topbar-actions">
      <span className="prototype-chip"><span /> Demo workspace</span>
      <div className="notification-wrap"><button className={`icon-button ${notificationsOpen ? 'icon-button-on' : ''}`} onClick={() => setNotificationsOpen((value) => !value)} aria-label="Notifications"><Icon name="bell" size={18} /><i /></button>{notificationsOpen && <div className="notification-popover"><strong>You're all caught up</strong><p>Your library updates will show here.</p><span>DEMO NOTIFICATIONS</span></div>}</div>
      <div className="topbar-avatar">{initialsFor(name)}</div>
    </div>
  </header>
}

function PageTitle({ eyebrow, title, description, action }) {
  return <div className="page-title-row"><div><div className="eyebrow page-eyebrow">{eyebrow}</div><h1 className="page-title">{title}</h1>{description && <p className="page-description">{description}</p>}</div>{action}</div>
}

function StatCard({ icon, label, value, detail, tone, trend }) {
  return <article className="stat-card"><div className={`stat-icon ${tone}`}><Icon name={icon} size={19} /></div><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-detail">{trend && <span className="stat-trend">{trend}</span>}{detail}</div></article>
}

function Status({ children }) {
  const type = children === 'Due soon' ? 'status-warn' : children === 'Overdue' ? 'status-danger' : children === 'Returned' ? 'status-neutral' : 'status-good'
  return <span className={`status-pill ${type}`}><i />{children}</span>
}

function BookCard({ book, reserved, onReserve }) {
  return <article className="book-card"><div className="book-card-top"><Cover cover={book.cover} mark={book.mark} /><span className="category-tag">{book.category}</span></div><h3>{book.title}</h3><p className="book-author">by {book.author}</p><div className="book-card-bottom"><span className={book.available ? 'availability' : 'availability-unavailable'}><i />{book.available ? `${book.available} available` : 'All checked out'}</span><button className={`reserve-button ${reserved ? 'reserved-button' : ''}`} disabled={reserved} onClick={() => onReserve(book)}>{reserved ? 'Reserved' : book.available ? 'Reserve' : 'Join waitlist'}{!reserved && book.available && <Icon name="arrow" size={15} />}</button></div></article>
}

function formatMemberDate(value, options = { month: 'short', day: '2-digit', year: 'numeric' }) {
  if (!value) return '?'
  const date = new Date(String(value).slice(0, 10) + 'T00:00:00Z')
  return Number.isNaN(date.getTime()) ? '?' : date.toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
}

function memberLoanState(loan) {
  if (loan.return_status === 'returned') return 'Returned'
  if (loan.return_status === 'overdue') return 'Overdue'
  const due = new Date(String(loan.due_on).slice(0, 10) + 'T00:00:00Z').getTime()
  const days = Math.ceil((due - Date.now()) / 86400000)
  return days >= 0 && days <= 7 ? 'Due soon' : 'On track'
}

function useMemberBorrowing(enabled) {
  const [loans, setLoans] = useState([])
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!enabled) {
      setLoans([])
      setLoading(false)
      setError('')
      return undefined
    }
    const controller = new AbortController()
    setLoading(true)
    setError('')
    async function loadHistory() {
      try {
        const response = await fetch('/api/member/borrowing', { credentials: 'same-origin', signal: controller.signal })
        const payload = await response.json()
        if (!response.ok) throw new Error(payload.error?.message || 'Could not load your borrowing history.')
        if (!Array.isArray(payload.data)) throw new Error('The borrowing history response was not valid.')
        setLoans(payload.data)
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setLoans([])
          setError(requestError.message || 'Could not load your borrowing history.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    loadHistory()
    return () => controller.abort()
  }, [enabled])

  return { loans, loading, error }
}

function useMemberAvailableBooks() {
  const [books, setBooks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    async function loadBooks() {
      try {
        const response = await fetch('/api/books?limit=3&offset=0', { signal: controller.signal })
        const payload = await response.json()
        if (!response.ok) throw new Error(payload.error?.message || 'Could not load available books.')
        if (!Array.isArray(payload.data)) throw new Error('The catalogue response was not valid.')
        const covers = ['cover-ochre', 'cover-sage', 'cover-rose']
        setBooks(payload.data.map((book, index) => ({
          id: book.book_id,
          title: book.title,
          author: book.authors?.map((author) => author.name).filter(Boolean).join(', ') || 'Author not listed',
          category: book.categories?.map((category) => category.name).filter(Boolean).join(', ') || 'Uncategorised',
          available: Number(book.available_copies ?? 0),
          cover: covers[index % covers.length],
          mark: book.title?.trim()?.[0]?.toUpperCase() || 'B',
        })))
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setBooks([])
          setError(requestError.message || 'Could not load available books.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    loadBooks()
    return () => controller.abort()
  }, [])

  return { books, loading, error }
}

function CatalogPage({ query, setQuery, reservedIds, onReserve, role }) {
  const [books, setBooks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    const search = query.trim()
    const searchParams = new URLSearchParams({ limit: '100', offset: '0' })
    if (search) searchParams.set('q', search)
    async function loadCatalog() {
      try {
        const response = await fetch(`/api/books?${searchParams.toString()}`, { signal: controller.signal })
        const payload = await response.json()
        if (!response.ok) throw new Error(payload.error?.message || 'Could not load the live catalogue.')
        if (!Array.isArray(payload.data)) throw new Error('The catalogue response was not valid.')
        const covers = ['cover-ochre', 'cover-sage', 'cover-rose', 'cover-blue', 'cover-lilac']
        setBooks(payload.data.map((book, index) => ({
          id: book.book_id,
          title: book.title,
          author: book.authors?.map((author) => author.name).filter(Boolean).join(', ') || 'Author not listed',
          category: book.categories?.map((category) => category.name).filter(Boolean).join(', ') || 'Uncategorised',
          available: Number(book.available_copies ?? 0),
          cover: covers[index % covers.length],
          mark: book.title?.trim()?.[0]?.toUpperCase() || 'B',
        })))
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setBooks([])
          setError(requestError.message || 'Could not load the live catalogue.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    loadCatalog()
    return () => controller.abort()
  }, [query])

  return <><PageTitle eyebrow={role === 'member' ? 'YOUR READING LIFE' : 'LIBRARY COLLECTION'} title={role === 'member' ? 'Find your next read.' : 'The collection.'} description={query.trim() ? `Live results for “${query.trim()}”.` : 'Browse books and current copy availability from the live library catalogue.'} /><div className="catalog-controls"><span className="result-count">{loading ? 'SEARCHING LIVE CATALOGUE…' : error ? 'CATALOGUE UNAVAILABLE' : `${books.length} BOOKS SHOWN`}</span>{query.trim() && <button className="text-link" onClick={() => setQuery('')}>Clear search <Icon name="close" size={14} /></button>}</div>{loading ? <div className="empty-state" role="status"><p>Loading books from Neon…</p></div> : error ? <p className="assistant-error" role="alert">{error}</p> : books.length ? <div className="books-grid catalog-grid">{books.map((book) => <BookCard key={book.id} book={book} reserved={reservedIds.includes(book.id)} onReserve={onReserve} />)}</div> : <div className="empty-state"><h3>No matching books</h3><p>The live catalogue returned no books for this search.</p></div>}</>
}

function BorrowTable({ loans, compact = false, statusFilter = 'All activity' }) {
  const displayedLoans = (compact ? loans.slice(0, 2) : loans).filter((loan) => statusFilter === 'All activity' || memberLoanState(loan) === statusFilter)
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>BOOK</th><th>DATE BORROWED</th><th>DUE DATE</th><th>STATUS</th></tr></thead><tbody>{displayedLoans.map((loan) => <tr key={loan.borrow_record_id}><td><div className="table-book"><Cover cover="cover-sage" mark={loan.title?.[0] || 'B'} small /><span><strong>{loan.title}</strong><small>{Array.isArray(loan.authors) ? loan.authors.join(', ') : ''}</small></span></div></td><td>{formatMemberDate(loan.borrowed_at)}</td><td>{formatMemberDate(loan.due_on)}</td><td><Status>{memberLoanState(loan)}</Status></td></tr>)}</tbody></table></div>
}

function MemberOverview({ member, onNavigate, reservedIds, onReserve }) {
  const history = useMemberBorrowing(true)
  const recommendations = useMemberAvailableBooks()
  const activeLoans = history.loans.filter((loan) => loan.return_status !== 'returned')
  const nextDueLoan = [...activeLoans].sort((a, b) => String(a.due_on).localeCompare(String(b.due_on)))[0]
  const returnedCount = history.loans.filter((loan) => loan.return_status === 'returned').length
  const displayName = [member?.firstName, member?.lastName].filter(Boolean).join(' ') || 'Member'

  return <>
    <PageTitle eyebrow="YOUR READING LIFE" title={<>Welcome back,<br className="mobile-break" /> {displayName.split(' ')[0]} <em>?</em></>} description={'Member ' + (member?.memberNumber || '') + ' ? your live borrowing and library activity.'} action={<button className="soft-button" onClick={() => onNavigate('catalog')}><Icon name="plus" size={17} /> Find a book</button>} />
    <div className="stats-grid member-stats"><StatCard icon="book" label="CURRENTLY ON LOAN" value={history.loading ? '?' : String(activeLoans.length)} detail="From your live borrowing history" tone="stat-sage" /><StatCard icon="calendar" label="NEXT DUE DATE" value={history.loading ? '?' : formatMemberDate(nextDueLoan?.due_on, { month: 'short', day: '2-digit' })} detail={nextDueLoan?.title || (history.loading ? 'Checking your loans' : 'No active loans')} tone="stat-gold" /><StatCard icon="chart" label="RETURNED" value={history.loading ? '?' : String(returnedCount)} detail="Books returned in your history" tone="stat-lilac" />{history.error && <p className="assistant-error" role="alert">{history.error}</p>}</div>
    <section className="member-hero"><div className="member-hero-copy"><span className="hero-kicker"><Icon name="spark" size={15} /> A NOTE FROM YOUR LIBRARY</span><h2>Stories can take you<br />anywhere.</h2><p>Not sure what to read next? Your Reading Assistant has a few thoughtful suggestions.</p><button className="hero-button" onClick={() => onNavigate('assistant')}>Ask your assistant <Icon name="arrow" size={16} /></button></div><div className="hero-art" aria-hidden="true"><div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><div className="hero-sun" /><div className="hero-stack"><span /><span /><span /></div><span className="hero-star star-one">???</span><span className="hero-star star-two">???</span><span className="hero-quote">???A book is<br />a doorway.???</span></div></section>
    <section className="content-section"><div className="section-heading"><div><span className="eyebrow">PICK UP WHERE YOU LEFT OFF</span><h2>Your borrowing</h2></div><button className="text-link" onClick={() => onNavigate('loans')}>View history <Icon name="arrow" size={15} /></button></div><div className="panel">{history.loading ? <div className="empty-state" role="status"><p>Loading your borrowing history?</p></div> : history.error ? <p className="assistant-error" role="alert">{history.error}</p> : history.loans.length ? <BorrowTable loans={history.loans} compact /> : <div className="empty-state"><h3>No borrowing history yet</h3><p>Your future loans will appear here.</p></div>}</div></section>
    <section className="content-section"><div className="section-heading"><div><span className="eyebrow">A FEW GOOD PLACES TO START</span><h2>Available for you</h2></div><button className="text-link" onClick={() => onNavigate('catalog')}>Browse all <Icon name="arrow" size={15} /></button></div>{recommendations.loading ? <div className="empty-state" role="status"><p>Loading available books?</p></div> : recommendations.error ? <p className="assistant-error" role="alert">{recommendations.error}</p> : recommendations.books.length ? <div className="books-grid">{recommendations.books.map((book) => <BookCard key={book.id} book={book} reserved={reservedIds.includes(book.id)} onReserve={onReserve} />)}</div> : <div className="empty-state"><h3>No books are listed yet</h3><p>Try the catalogue again later.</p></div>}</section>
  </>
}

function useProtectedApi(path, enabled, librarianToken) {
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!enabled) {
      setResult(null)
      setLoading(false)
      setError('')
      return undefined
    }
    const controller = new AbortController()
    setLoading(true)
    setError('')
    fetch(path, {
      credentials: 'same-origin',
      headers: librarianToken ? { authorization: `Bearer ${librarianToken}` } : {},
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json()
        if (!response.ok) throw new Error(payload.error?.message || 'Could not load live library data.')
        setResult(payload)
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') {
          setResult(null)
          setError(requestError.message || 'Could not load live library data.')
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [enabled, librarianToken, path])

  return { data: result?.data ?? null, pagination: result?.pagination ?? null, loading, error }
}

function LoansPage({ role, librarianToken }) {
  const [statusFilter, setStatusFilter] = useState('All activity')
  const [overdueOffset, setOverdueOffset] = useState(0)
  const history = useMemberBorrowing(role === 'member')
  const dashboard = useProtectedApi('/api/librarian/dashboard', role === 'librarian', librarianToken)
  const overdue = useProtectedApi(`/api/borrowing?status=overdue&limit=100&offset=${overdueOffset}`, role === 'librarian', librarianToken)
  if (role === 'member') return <><PageTitle eyebrow="YOUR READING LIFE" title="Borrowing history" description="Your current and past loans from the live library record." /><div className="history-summary"><div><span className="eyebrow">TOTAL LOANS</span><strong>{history.loading ? '?' : String(history.loans.length)} <small>in your history</small></strong></div><div className="history-divider" /><div><span className="eyebrow">CURRENTLY ON LOAN</span><strong>{history.loading ? '?' : String(history.loans.filter((loan) => loan.return_status !== 'returned').length)} <small>active records</small></strong></div><div className="history-divider" /><div className="history-note"><Icon name="spark" size={18} /><span>These details are tied to your verified member session.</span></div></div><div className="section-heading loans-heading"><div><span className="eyebrow">ALL ACTIVITY</span><h2>Your loans</h2></div><label className="filter-select-wrap"><Icon name="filter" size={15} /><select className="filter-select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option>All activity</option><option>Due soon</option><option>On track</option><option>Overdue</option><option>Returned</option></select></label></div><div className="panel">{history.loading ? <div className="empty-state" role="status"><p>Loading your borrowing history?</p></div> : history.error ? <p className="assistant-error" role="alert">{history.error}</p> : history.loans.length ? <BorrowTable loans={history.loans} statusFilter={statusFilter} /> : <div className="empty-state"><h3>No borrowing history yet</h3><p>Your future loans will appear here.</p></div>}</div></>
  const summary = dashboard.data
  const rows = Array.isArray(overdue.data) ? overdue.data : []
  const totalOverdue = Number(summary?.overdue_count ?? 0)
  const pageEnd = Math.min(overdueOffset + rows.length, totalOverdue)
  return <><PageTitle eyebrow="LENDING DESK" title="Borrowing activity" description="A clear view of what's out, what's due, and what came home." /><div className="stats-grid"><StatCard icon="book" label="ACTIVE LOANS" value={dashboard.loading ? '…' : String(summary?.current_loans ?? 0)} detail="Currently checked out" tone="stat-sage" /><StatCard icon="calendar" label="DUE THIS WEEK" value={dashboard.loading ? '…' : String(summary?.due_this_week ?? 0)} detail="Active loans due in seven days" tone="stat-gold" /><StatCard icon="clock" label="OVERDUE NOW" value={dashboard.loading ? '…' : String(summary?.overdue_count ?? 0)} detail="Past due and not returned" tone="stat-rose" />{(dashboard.error || overdue.error) && <p className="assistant-error" role="alert">{dashboard.error || overdue.error}</p>}</div><section className="content-section"><div className="section-heading"><div><span className="eyebrow">NEEDS A LITTLE FOLLOW-UP</span><h2>Overdue loans</h2></div><div className="result-count">{totalOverdue ? `SHOWING ${overdueOffset + (rows.length ? 1 : 0)}–${pageEnd} OF ${totalOverdue}` : 'NO OVERDUE LOANS'} <button className="text-link" disabled={overdueOffset === 0 || overdue.loading} onClick={() => setOverdueOffset((offset) => Math.max(0, offset - 100))}>Previous</button> <button className="text-link" disabled={pageEnd >= totalOverdue || overdue.loading} onClick={() => setOverdueOffset((offset) => offset + 100)}>Next</button></div></div><OverdueTable loans={rows} loading={overdue.loading} error={overdue.error} total={totalOverdue} offset={overdueOffset} /></section></>
}

function OverdueTable({ loans = [], loading = false, error = '', total, offset = 0 }) {
  const first = loans.length ? offset + 1 : 0
  const last = offset + loans.length
  return <div className="panel table-panel">{loading ? <div className="empty-state" role="status"><p>Loading overdue records…</p></div> : error ? <p className="assistant-error" role="alert">{error}</p> : loans.length ? <><div className="table-scroll"><table className="data-table"><thead><tr><th>MEMBER</th><th>BOOK</th><th>DUE DATE</th><th>STATUS</th></tr></thead><tbody>{loans.map((loan) => { const memberName = `${loan.first_name || ''} ${loan.last_name || ''}`.trim() || loan.member_number || 'Member'; return <tr key={loan.borrow_record_id}><td><div className="member-cell"><span className="avatar avatar-small avatar-sage">{initialsFor(memberName)}</span><strong>{memberName}</strong></div></td><td>{loan.title}</td><td>{formatMemberDate(loan.due_on)}</td><td><Status>Overdue</Status></td></tr> })}</tbody></table></div><div className="table-foot"><span>Showing {first}–{last} of {total ?? loans.length} overdue records</span><span>Live database</span></div></> : <div className="empty-state"><h3>No overdue loans</h3><p>There are no active records past their due date.</p></div>}</div>
}

function PopularList({ books = [] }) {
  const max = Math.max(...books.map((book) => Number(book.total_borrows) || 0), 1)
  const covers = ['cover-ochre', 'cover-sage', 'cover-rose', 'cover-blue', 'cover-lilac']
  return <div className="popular-list">{books.map((book, index) => { const borrows = Number(book.total_borrows) || 0; const authors = Array.isArray(book.authors) ? book.authors.join(', ') : 'Author not listed'; return <div className="popular-row" key={book.book_id}><span className="popular-rank">{String(index + 1).padStart(2, '0')}</span><Cover cover={covers[index % covers.length]} mark={book.title?.trim()?.[0]?.toUpperCase() || 'B'} small /><div className="popular-copy"><strong>{book.title}</strong><span>{authors}</span><div className="popular-bar"><i style={{ width: `${(borrows / max) * 100}%` }} /></div></div><span className="popular-count">{borrows}<small>loans</small></span></div> })}</div>
}

function LibrarianOverview({ name, onNavigate, onToast, librarianToken }) {
  const dashboard = useProtectedApi('/api/librarian/dashboard', true, librarianToken)
  const data = dashboard.data
  const weekly = Array.isArray(data?.weekly_borrows) ? data.weekly_borrows : []
  const weeklyMax = Math.max(...weekly.map((item) => Number(item.count) || 0), 0)
  const dateLabel = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).toUpperCase()
  return <><PageTitle eyebrow={`${dateLabel} · LIBRARY DESK`} title={<>Good morning,<br className="mobile-break" /> {name.split(' ')[0]} <em>☀</em></>} description="Here's the live picture of your library today." action={<button className="soft-button" onClick={() => onToast('Showing live borrowing totals from the current month.')}><Icon name="calendar" size={16} /> This month <Icon name="chevrondown" size={14} /></button>} /><div className="stats-grid librarian-stats"><StatCard icon="book" label="BOOKS IN COLLECTION" value={dashboard.loading ? '…' : String(data?.total_books ?? 0)} detail={`${Number(data?.registered_copies ?? 0).toLocaleString()} registered copies`} tone="stat-sage" /><StatCard icon="users" label="REGISTERED MEMBERS" value={dashboard.loading ? '…' : String(data?.total_members ?? 0)} detail="Member records in the library" tone="stat-lilac" /><StatCard icon="clock" label="CURRENTLY ON LOAN" value={dashboard.loading ? '…' : String(data?.current_loans ?? 0)} detail="Not yet returned" tone="stat-gold" /><StatCard icon="calendar" label="OVERDUE ITEMS" value={dashboard.loading ? '…' : String(data?.overdue_count ?? 0)} detail="Active loans past due" tone="stat-rose" />{dashboard.error && <p className="assistant-error" role="alert">{dashboard.error}</p>}</div>
    <div className="librarian-grid"><section className="panel popular-panel"><div className="panel-heading"><div><span className="eyebrow">READERS CAN'T PUT THESE DOWN</span><h2>Most borrowed</h2></div><button className="text-link" onClick={() => onNavigate('catalog')}>Full catalogue <Icon name="arrow" size={15} /></button></div>{dashboard.loading ? <div className="empty-state" role="status"><p>Loading borrowing statistics…</p></div> : dashboard.error ? <p className="assistant-error" role="alert">{dashboard.error}</p> : data?.popular_books?.length ? <PopularList books={data.popular_books} /> : <div className="empty-state"><h3>No borrowing records yet</h3><p>Popular titles appear after books are borrowed.</p></div>}<div className="popular-footer"><span><i /> Based on recorded borrowing activity</span><span>ALL TIME</span></div></section><section className="panel activity-panel"><div className="panel-heading"><div><span className="eyebrow">A STEADY RHYTHM</span><h2>Borrowing activity</h2></div><span className="chart-period">LAST FOUR WEEKS</span></div><div className="activity-total"><strong>{dashboard.loading ? '…' : Number(data?.monthly_borrows ?? 0).toLocaleString()}</strong><span>borrowings this month</span></div><div className="bar-chart" aria-label="Recorded weekly borrowing activity">{weekly.map((item, index) => { const count = Number(item.count) || 0; const height = weeklyMax ? Math.max(6, count / weeklyMax * 100) : 0; return <div className="bar-col" key={item.label}><span title={`${item.label}: ${count} borrowings`} style={{ height: `${height}%` }} className={index === weekly.length - 1 ? 'bar-highlight' : ''} /></div> })}</div><div className="chart-labels">{weekly.map((item) => <span key={item.label}>{item.label}</span>)}</div></section></div>
    <section className="content-section librarian-overdue"><div className="section-heading"><div><span className="eyebrow">A KIND REMINDER GOES A LONG WAY</span><h2>Overdue overview <span className="count-badge">{dashboard.loading ? '…' : Number(data?.overdue_count ?? 0).toLocaleString()}</span></h2></div><button className="text-link" onClick={() => onNavigate('loans')}>View all activity <Icon name="arrow" size={15} /></button></div><OverdueTable loans={data?.overdue_records || []} loading={dashboard.loading} error={dashboard.error} total={data?.overdue_count} /></section>
  </>
}

function MembersPage({ onToast, librarianToken }) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(null)
  const dashboard = useProtectedApi('/api/librarian/dashboard', true, librarianToken)
  const membersPath = `/api/members?limit=25&offset=0${query.trim() ? `&q=${encodeURIComponent(query.trim())}` : ''}`
  const directory = useProtectedApi(membersPath, true, librarianToken)
  const history = useProtectedApi(selected ? `/api/members/${selected.member_id}/borrowing?limit=100&offset=0` : '', Boolean(selected), librarianToken)
  const membersData = Array.isArray(directory.data) ? directory.data : []
  return <><PageTitle eyebrow="THE PEOPLE BEHIND THE PAGES" title="Our members." description="Search registered members and open their live borrowing history." action={<button className="soft-button" onClick={() => onToast('Member creation is not connected in this prototype.')}><Icon name="plus" size={16} /> Add member</button>} /><div className="stats-grid"><StatCard icon="users" label="REGISTERED MEMBERS" value={dashboard.loading ? '…' : String(dashboard.data?.total_members ?? 0)} detail="Member records in the library" tone="stat-lilac" /><StatCard icon="book" label="CURRENTLY ON LOAN" value={dashboard.loading ? '…' : String(dashboard.data?.current_loans ?? 0)} detail="Across all members" tone="stat-sage" /><StatCard icon="clock" label="OVERDUE RECORDS" value={dashboard.loading ? '…' : String(dashboard.data?.overdue_count ?? 0)} detail="Past due and not returned" tone="stat-gold" />{dashboard.error && <p className="assistant-error" role="alert">{dashboard.error}</p>}</div><div className="section-heading loans-heading"><div><span className="eyebrow">MEMBER DIRECTORY</span><h2>Find a member</h2></div><span className="result-count">{directory.loading ? 'LOADING' : `${membersData.length} SHOWN`}</span></div><div className="panel table-panel"><div style={{ padding: '12px 14px' }}><input className="text-input" style={{ maxWidth: 360 }} value={query} onChange={(event) => { setQuery(event.target.value); setSelected(null) }} placeholder="Search by name, number, or email" aria-label="Search members" /></div>{directory.loading ? <div className="empty-state" role="status"><p>Searching member records…</p></div> : directory.error ? <p className="assistant-error" role="alert">{directory.error}</p> : membersData.length ? <><div className="table-scroll"><table className="data-table"><thead><tr><th>MEMBER</th><th>MEMBER NUMBER</th><th>STATUS</th><th>JOINED</th><th /></tr></thead><tbody>{membersData.map((person) => { const fullName = `${person.first_name} ${person.last_name}`; return <tr key={person.member_id}><td><div className="member-cell"><span className="avatar avatar-small avatar-sage">{initialsFor(fullName)}</span><strong>{fullName}</strong></div></td><td>{person.member_number}</td><td>{person.status}</td><td>{formatMemberDate(person.joined_at)}</td><td><button className="text-link" onClick={() => setSelected(person)} aria-label={`View borrowing history for ${fullName}`}>View history <Icon name="arrow" size={14} /></button></td></tr> })}</tbody></table></div><div className="table-foot"><span>Live member records · showing up to 25</span><span>Read only</span></div></> : <div className="empty-state"><h3>No matching members</h3><p>Try a different name, member number, or email.</p></div>}</div>{selected && <section className="content-section"><div className="section-heading"><div><span className="eyebrow">MEMBER HISTORY</span><h2>{selected.first_name} {selected.last_name}</h2><p className="page-description">{selected.member_number}</p></div><button className="text-link" onClick={() => setSelected(null)}>Close history <Icon name="close" size={14} /></button></div><div className="panel">{history.loading ? <div className="empty-state" role="status"><p>Loading borrowing history…</p></div> : history.error ? <p className="assistant-error" role="alert">{history.error}</p> : history.data?.length ? <BorrowTable loans={history.data} /> : <div className="empty-state"><h3>No borrowing history</h3><p>This member has no recorded loans.</p></div>}</div></section>}</>
}

function AssistantPage({ role, name, librarianToken }) {
  const description = role === 'member'
    ? 'Ask about the live catalogue and book availability.'
    : 'Ask about live availability or look up a member by number.'
  return <><PageTitle eyebrow="A THOUGHTFUL LITTLE HELPER" title={role === 'member' ? 'Your reading companion.' : 'Your library companion.'} description={description} /><div className="assistant-layout"><div className="assistant-intro"><div className="assistant-orb"><Icon name="spark" size={29} /></div><span className="eyebrow">HERE FOR THE NEXT CHAPTER</span><h2>{role === 'member' ? 'A good question can lead anywhere.' : 'A clearer view of your library starts here.'}</h2><p>{role === 'member' ? 'Chapter and Gemini begin a natural conversation, with your private borrowing history protected by your member sign-in.' : 'Chapter and Gemini begin a natural conversation. Library facts use live data, and member history stays protected by librarian authorization.'}</p><div className="assistant-capabilities"><span><i /> Live book availability</span><span><i /> Natural conversation</span>{role === 'librarian' && <span><i /> Protected member history</span>}</div></div></div><AiConversationPanel role={role} librarianToken={librarianToken} /></>
}

function AiConversationPanel({ role, librarianToken }) {
  const [messages, setMessages] = useState([])
  const [turnQueue, setTurnQueue] = useState([])
  const [typingMessageId, setTypingMessageId] = useState(null)
  const [streamFinished, setStreamFinished] = useState(false)
  const [status, setStatus] = useState('ready')
  const [activeSpeaker, setActiveSpeaker] = useState('Chapter Assistant')
  const [error, setError] = useState('')
  const controllerRef = useRef(null)
  const turnIdRef = useRef(0)
  const typingMessage = messages.find((message) => message.id === typingMessageId)
  const visibleSpeaker = typingMessage?.name || turnQueue[0]?.name || activeSpeaker
  const statusText = status === 'running' ? `${visibleSpeaker} is typing…` : status === 'complete' ? 'Conversation complete · 3 pairs' : status === 'stopped' ? 'Conversation stopped' : 'Ready for a short AI-to-AI conversation'

  useEffect(() => () => controllerRef.current?.abort(), [])

  useEffect(() => {
    if (typingMessageId !== null || !turnQueue.length) return
    const [nextTurn, ...remaining] = turnQueue
    setTurnQueue(remaining)
    setMessages((current) => [...current, { ...nextTurn, displayedText: '', typing: true }])
    setTypingMessageId(nextTurn.id)
  }, [turnQueue, typingMessageId])

  useEffect(() => {
    if (typingMessageId === null) return
    const turn = messages.find((message) => message.id === typingMessageId)
    if (!turn) return
    let position = turn.displayedText.length
    if (position >= turn.text.length) {
      setMessages((current) => current.map((message) => message.id === typingMessageId ? { ...message, typing: false } : message))
      setTypingMessageId(null)
      return
    }
    const timer = window.setInterval(() => {
      position = Math.min(position + 1, turn.text.length)
      const displayedText = turn.text.slice(0, position)
      setMessages((current) => current.map((message) => message.id === typingMessageId ? { ...message, displayedText } : message))
      if (position >= turn.text.length) {
        window.clearInterval(timer)
        setMessages((current) => current.map((message) => message.id === typingMessageId ? { ...message, typing: false } : message))
        setTypingMessageId(null)
      }
    }, 30)
    return () => window.clearInterval(timer)
  }, [typingMessageId])

  useEffect(() => {
    if (status === 'running' && streamFinished && typingMessageId === null && turnQueue.length === 0) setStatus('complete')
  }, [status, streamFinished, typingMessageId, turnQueue.length])

  function haltTyping() {
    setTurnQueue([])
    setMessages((current) => current.map((message) => message.typing ? { ...message, typing: false } : message))
    setTypingMessageId(null)
  }

  async function startConversation() {
    if (status === 'running') return
    const controller = new AbortController()
    controllerRef.current = controller
    setMessages([])
    setTurnQueue([])
    setTypingMessageId(null)
    setStreamFinished(false)
    turnIdRef.current = 0
    setError('')
    setActiveSpeaker('Chapter Assistant')
    setStatus('running')
    try {
      const response = await fetch('/api/assistant/ai-conversation', {
        method: 'POST',
        credentials: 'same-origin',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          ...(role === 'librarian' && librarianToken ? { authorization: `Bearer ${librarianToken}` } : {}),
        },
        body: JSON.stringify({}),
      })
      if (!response.ok) {
        const payload = await response.json()
        throw new Error(payload.error?.message || 'The conversation could not start.')
      }
      if (!response.body) throw new Error('Streaming responses are not supported by this browser.')
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let pending = ''
      let completed = false
      while (true) {
        const { value, done } = await reader.read()
        pending += decoder.decode(value || new Uint8Array(), { stream: !done })
        const blocks = pending.split(/\r?\n\r?\n/)
        pending = blocks.pop() || ''
        for (const block of blocks) {
          const event = block.split(/\r?\n/).find((line) => line.startsWith('event:'))?.slice(6).trim()
          const data = block.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n')
          if (!event || !data) continue
          const payload = JSON.parse(data)
          if (event === 'generating') setActiveSpeaker(payload.speaker === 'gemini' ? 'Gemini' : 'Chapter Assistant')
          if (event === 'turn') setTurnQueue((current) => [...current, { ...payload, id: ++turnIdRef.current }])
          if (event === 'done') {
            completed = true
            setStreamFinished(true)
          }
          if (event === 'error') throw new Error(payload.message || 'The conversation could not continue.')
        }
        if (done) break
      }
      if (!completed && !controller.signal.aborted) throw new Error('The conversation stream ended before all turns completed.')
    } catch (requestError) {
      if (requestError.name === 'AbortError') {
        haltTyping()
        setStatus('stopped')
      } else {
        haltTyping()
        setStatus('ready')
        setError(requestError.message || 'The conversation is unavailable right now.')
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
    }
  }

  function stopConversation() {
    controllerRef.current?.abort()
    haltTyping()
    setStreamFinished(false)
    setStatus('stopped')
  }

  return <section className="panel ai-conversation-panel" aria-labelledby="ai-conversation-title">
    <div className="ai-conversation-heading"><div><span className="eyebrow">A LITTLE BOOKISH EXCHANGE</span><h2 id="ai-conversation-title">Natural AI-to-AI conversation</h2><p>Chapter starts the conversation; Gemini responds as a separate persona using the same model.</p></div><span className={`ai-conversation-status status-${status}`} role="status"><i />{statusText}</span></div>
    <div className="ai-conversation-messages" aria-live="polite">
      {!messages.length && status !== 'running' && <p className="ai-conversation-empty">Start a conversation and watch Chapter and Gemini trade a few thoughtful turns.</p>}
      {messages.map((message, index) => <article key={message.id ?? `${message.speaker}-${index}`} className={`ai-turn ai-turn-${message.speaker}${message.typing ? ' ai-turn-typing' : ''}`}><span className="ai-turn-avatar">{message.speaker === 'chapter' ? 'C' : 'G'}</span><div><strong>{message.name}</strong><p>{message.displayedText ?? message.text}</p></div></article>)}
      {status === 'running' && <div className={`ai-generating ai-generating-${visibleSpeaker === 'Gemini' ? 'gemini' : 'chapter'}`} role="status"><span className="ai-spinner" />{visibleSpeaker} is typing…</div>}
    </div>
    {error && <p className="assistant-error" role="alert">{error}</p>}
    <div className="ai-conversation-actions"><button className="ai-start-button" onClick={startConversation} disabled={status === 'running'}>{status === 'complete' || status === 'stopped' ? 'Start Again' : 'Start Conversation'}</button>{status === 'running' && <button className="ai-stop-button" onClick={stopConversation}>Stop Conversation</button>}<span>Limited to 3 conversation pairs</span></div>
    <p className="ai-conversation-note">When library facts come up, the conversation can check the live catalogue. Member history remains protected by your current sign-in permissions.</p>
  </section>
}

function ChatPanel({ role, name, librarianToken }) {
  const intro = role === 'member'
    ? `Hi ${name}! Ask me about a book or its current availability in the library.`
    : `Hello ${name.split(' ')[0]}. I can check live availability or help with a member history using an exact member number.`
  const [messages, setMessages] = useState([{ role: 'assistant', content: intro }])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const prompts = role === 'member'
    ? ['Is Dune available?', 'Find books about nature', 'How many copies does a title have?']
    : ['Check availability for Dune', 'Search for books about history', 'Look up a member borrowing history']

  async function sendMessage(value = input) {
    const question = value.trim()
    if (!question || busy) return
    const nextMessages = [...messages, { role: 'user', content: question }]
    setMessages(nextMessages)
    setInput('')
    setError('')
    setBusy(true)
    try {
      const response = await fetch('/api/assistant/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          ...(role === 'librarian' && librarianToken ? { authorization: `Bearer ${librarianToken}` } : {}),
        },
        body: JSON.stringify({ messages: nextMessages.slice(-12) }),
      })
      const payload = await response.json()
      if (!response.ok) {
        if (response.status === 403) setMessages(messages)
        throw new Error(payload.error?.message || 'The assistant request failed.')
      }
      setMessages((current) => [...current, { role: 'assistant', content: payload.answer, databaseQueried: payload.databaseQueried }])
    } catch (requestError) {
      setError(requestError.message || 'The assistant is unavailable right now.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="panel chat-panel">
    <div className="chat-header"><div className="chat-avatar"><Icon name="spark" size={19} /></div><div><strong>Chapter assistant</strong><span><i /> Gemini · live library data</span></div><span className="chat-demo-label">LIVE</span></div>
    <div className="chat-messages" aria-live="polite">{messages.map((message, index) => <div className={`chat-message ${message.role === 'user' ? 'message-user' : ''}`} key={`${message.role}-${index}`}><span className={`message-avatar ${message.role === 'user' ? 'message-avatar-user' : ''}`}>{message.role === 'user' ? initialsFor(name) : <Icon name="spark" size={14} />}</span><div><small>{message.role === 'user' ? 'You' : 'Chapter assistant'}</small><p>{message.content}</p>{message.databaseQueried && <small className="message-source">Live database checked</small>}</div></div>)}{busy && <div className="chat-message"><span className="message-avatar"><Icon name="spark" size={14} /></span><div><small>Chapter assistant</small><p>Checking the live library…</p></div></div>}</div>
    {error && <p className="assistant-error" role="alert">{error}</p>}
    <div className="prompt-row">{prompts.map((prompt) => <button key={prompt} disabled={busy} onClick={() => sendMessage(prompt)}>{prompt}</button>)}</div>
    <form className="chat-compose" onSubmit={(event) => { event.preventDefault(); sendMessage() }}><input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about books and library availability..." aria-label="Message the library assistant" disabled={busy} /><button type="submit" disabled={!input.trim() || busy} aria-label="Send message"><Icon name="send" size={17} /></button></form>
    <div className="chat-disclaimer">{role === 'member' ? 'Your sign-in protects your own borrowing history. Librarian authorization is needed for other members.' : 'Answers use live database results. Member histories require librarian authorization.'}</div>
  </section>
}
function App() {
  const [role, setRole] = useState(null)
  const [personName, setPersonName] = useState('')
  const [member, setMember] = useState(null)
  const [restoringSession, setRestoringSession] = useState(true)
  const [librarianToken, setLibrarianToken] = useState('')
  const [active, setActive] = useState('overview')
  const [query, setQuery] = useState('')
  const [reservedIds, setReservedIds] = useState([])
  const [toast, setToast] = useState('')
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    let activeRequest = true
    fetch('/api/member/me', { credentials: 'same-origin' })
      .then(async (response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (!activeRequest || !payload?.data?.member) return
        const signedInMember = payload.data.member
        setMember(signedInMember)
        setPersonName([signedInMember.firstName, signedInMember.lastName].filter(Boolean).join(' '))
        setRole('member')
      })
      .catch(() => {})
      .finally(() => { if (activeRequest) setRestoringSession(false) })
    return () => { activeRequest = false }
  }, [])

  function enterDashboard(nextRole, identity, token) {
    setRole(nextRole)
    if (nextRole === 'member') {
      setMember(identity)
      setPersonName([identity?.firstName, identity?.lastName].filter(Boolean).join(' ') || 'Member')
    } else {
      setMember(null)
      setPersonName(identity)
    }
    setLibrarianToken(token)
    setActive('overview')
    setQuery('')
  }

  async function signOut() {
    if (role === 'member') {
      try { await fetch('/api/member/logout', { method: 'POST', credentials: 'same-origin' }) } catch {}
    }
    setRole(null)
    setMember(null)
    setLibrarianToken('')
    setActive('overview')
    setQuery('')
  }

  function notify(message) {
    setToast(message)
    window.setTimeout(() => setToast(''), 3200)
  }

  function reserveBook(book) {
    if (!book.available) {
      notify(`Waitlist request for “${book.title}” saved in this demo.`)
      return
    }
    setReservedIds((current) => current.includes(book.id) ? current : [...current, book.id])
    notify(`“${book.title}” reserved in this demo.`)
  }

  const page = useMemo(() => {
    if (active === 'overview') return role === 'member'
      ? <MemberOverview member={member} onNavigate={setActive} reservedIds={reservedIds} onReserve={reserveBook} />
      : <LibrarianOverview name={personName} onNavigate={setActive} onToast={notify} librarianToken={librarianToken} />
    if (active === 'catalog') return <CatalogPage query={query} setQuery={setQuery} reservedIds={reservedIds} onReserve={reserveBook} role={role} />
    if (active === 'loans') return <LoansPage role={role} librarianToken={librarianToken} />
    if (active === 'members') return <MembersPage onToast={notify} librarianToken={librarianToken} />
    return <AssistantPage role={role} name={personName} librarianToken={librarianToken} />
  }, [active, role, query, reservedIds, personName, librarianToken, member])

  if (restoringSession && !role) return <div className="welcome-page min-h-screen" role="status">Loading your library…</div>
  if (!role) return <Welcome onEnter={enterDashboard} />

  return <div className="app-shell">
    <Sidebar role={role} name={personName} member={member} active={active} onNavigate={setActive} onExit={signOut} mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
    {mobileOpen && <button className="sidebar-scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation overlay" />}
    <div className="app-main"><Topbar role={role} name={personName} onMenu={() => setMobileOpen(true)} query={query} setQuery={setQuery} onNavigate={setActive} /><main className="dashboard-content"><div className="sample-banner"><span><i /> {active === 'assistant' ? 'LIVE CHAT' : role === 'member' && (active === 'overview' || active === 'loans') ? 'LIVE MEMBER DATA' : role === 'librarian' ? 'LIVE LIBRARY DATA' : 'SAMPLE DATA'}</span><span>{active === 'assistant' ? 'Live availability · protected member history' : role === 'member' ? 'Your account is tied to your verified member session' : role === 'librarian' ? 'Dashboard records and statistics are live from Neon' : 'Prototype preview · changes stay in this browser session'}</span></div>{page}<footer className="app-footer"><Brand /><span>Made for the love of a good story.</span><button onClick={signOut}>Switch workspace <Icon name="arrow" size={14} /></button></footer></main></div>
    {toast && <div className="toast"><span>✓</span>{toast}</div>}
  </div>
}

export default App
