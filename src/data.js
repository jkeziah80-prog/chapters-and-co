export const sampleBooks = [
  {
    id: 1,
    title: 'The Creative Act',
    author: 'Rick Rubin',
    category: 'Art & culture',
    available: 3,
    cover: 'cover-ochre',
    mark: 'A',
  },
  {
    id: 2,
    title: 'Braiding Sweetgrass',
    author: 'Robin Wall Kimmerer',
    category: 'Nature',
    available: 2,
    cover: 'cover-sage',
    mark: 'B',
  },
  {
    id: 3,
    title: 'Tomorrow, and Tomorrow, and Tomorrow',
    author: 'Gabrielle Zevin',
    category: 'Fiction',
    available: 1,
    cover: 'cover-rose',
    mark: 'T',
  },
  {
    id: 4,
    title: 'A Field Guide to Getting Lost',
    author: 'Rebecca Solnit',
    category: 'Essays',
    available: 4,
    cover: 'cover-blue',
    mark: 'F',
  },
  {
    id: 5,
    title: 'The Thursday Murder Club',
    author: 'Richard Osman',
    category: 'Mystery',
    available: 0,
    cover: 'cover-lilac',
    mark: 'T',
  },
  {
    id: 6,
    title: 'Crying in H Mart',
    author: 'Michelle Zauner',
    category: 'Memoir',
    available: 2,
    cover: 'cover-coral',
    mark: 'H',
  },
]

export const memberLoans = [
  { id: 'L-2408', title: 'The Creative Act', author: 'Rick Rubin', borrowed: 'May 18, 2025', due: 'Jun 01, 2025', state: 'Due soon', cover: 'cover-ochre' },
  { id: 'L-2392', title: 'Braiding Sweetgrass', author: 'Robin Wall Kimmerer', borrowed: 'May 10, 2025', due: 'Jun 07, 2025', state: 'On track', cover: 'cover-sage' },
  { id: 'L-2314', title: 'Crying in H Mart', author: 'Michelle Zauner', borrowed: 'Apr 18, 2025', due: 'May 02, 2025', state: 'Returned', cover: 'cover-coral' },
]

export const popularBooks = [
  { title: 'The Creative Act', author: 'Rick Rubin', borrows: 128, cover: 'cover-ochre', mark: 'A' },
  { title: 'Braiding Sweetgrass', author: 'Robin Wall Kimmerer', borrows: 104, cover: 'cover-sage', mark: 'B' },
  { title: 'Tomorrow, and Tomorrow, and Tomorrow', author: 'Gabrielle Zevin', borrows: 87, cover: 'cover-rose', mark: 'T' },
]

export const overdueLoans = [
  { member: 'Jordan Lee', initials: 'JL', title: 'The Midnight Library', due: 'May 14', days: 5, color: 'avatar-lilac' },
  { member: 'Priya Shah', initials: 'PS', title: 'Educated', due: 'May 16', days: 3, color: 'avatar-peach' },
  { member: 'Elliot Kim', initials: 'EK', title: 'The Song of Achilles', due: 'May 17', days: 2, color: 'avatar-blue' },
]

export const members = [
  { name: 'Maya Chen', initials: 'MC', number: 'MB-1028', active: 2, joined: 'Jan 2024', color: 'avatar-sage' },
  { name: 'Jordan Lee', initials: 'JL', number: 'MB-1042', active: 1, joined: 'Feb 2024', color: 'avatar-lilac' },
  { name: 'Priya Shah', initials: 'PS', number: 'MB-1083', active: 3, joined: 'Mar 2024', color: 'avatar-peach' },
  { name: 'Elliot Kim', initials: 'EK', number: 'MB-1117', active: 0, joined: 'Apr 2024', color: 'avatar-blue' },
]
