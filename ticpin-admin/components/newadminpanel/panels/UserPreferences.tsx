'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Coffee,
  Compass,
  Building2,
  Heart,
  Loader2,
  Mail,
  MapPin,
  Play,
  RefreshCcw,
  Search,
  Star,
  Ticket,
  TrendingUp,
  Users,
} from 'lucide-react';

import { adminApi, UserPreferenceCategory, UserPreferenceItem } from '@/lib/api/admin';

const categoryMeta: Record<UserPreferenceCategory, {
  title: string;
  label: string;
  description: string;
  icon: typeof Calendar;
  color: string;
}> = {
  events: {
    title: 'Events',
    label: 'Top event wishlists',
    description: 'Concerts, festivals, comedy shows and live experiences users are saving most.',
    icon: Calendar,
    color: 'bg-sky-50 text-sky-700 border-sky-100',
  },
  play: {
    title: 'Play',
    label: 'Top turf wishlists',
    description: 'Sports venues, courts and turf slots with the strongest user intent.',
    icon: Play,
    color: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  },
  dining: {
    title: 'Dining',
    label: 'Top dining wishlists',
    description: 'Restaurants, buffets and dining offers users prefer, save and revisit.',
    icon: Coffee,
    color: 'bg-amber-50 text-amber-700 border-amber-100',
  },
};

const categories: UserPreferenceCategory[] = ['events', 'play', 'dining'];

function emptyTotals() {
  return { likes: 0, bookings: 0, searches: 0, repeats: 0 };
}

function scoreFromTotals(totals: ReturnType<typeof emptyTotals>) {
  return Math.round((totals.likes + totals.bookings + totals.repeats) / 100);
}

export default function UserPreferencesPanel() {
  const [items, setItems] = useState<UserPreferenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<UserPreferenceCategory>('events');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState<10 | 20 | 30 | 50>(10);

  const loadPreferences = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await adminApi.getUserPreferences(50);
      setItems(response.data.items || []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load user preferences');
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPreferences();
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  const categoryItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter(item => item.category === activeCategory)
      .filter(item => {
        if (!q) return true;
        return [
          item.name,
          item.organizer,
          item.organizerEmail,
          item.city,
          ...item.tags,
        ].some(value => value.toLowerCase().includes(q));
      })
      .sort((a, b) => b.totalLikes - a.totalLikes)
      .slice(0, pageSize);
  }, [activeCategory, items, pageSize, searchQuery]);

  const activeMeta = categoryMeta[activeCategory];
  const totals = categoryItems.reduce(
    (acc, item) => ({
      likes: acc.likes + item.totalLikes,
      bookings: acc.bookings + item.bookings,
      searches: acc.searches + item.searches,
      repeats: acc.repeats + item.repeatUsers,
    }),
    emptyTotals()
  );

  const topSearchTerms = useMemo(() => {
    return [...items]
      .sort((a, b) => b.searches - a.searches)
      .slice(0, 5)
      .map(item => ({
        term: item.name,
        category: categoryMeta[item.category].title,
        count: item.searches,
      }));
  }, [items]);

  return (
    <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b]">
      <div className="min-w-0 flex-1">
        <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">User Preferences</h1>
              <p className="mt-1 text-xs text-slate-300">
                Live backend signals from user saves, bookings, repeat users and category-wise preference intent.
              </p>
            </div>
            <div className="hidden items-center gap-2 rounded-sm bg-[#1b313b] px-3 py-2 text-xs font-semibold text-slate-300 sm:flex">
              <TrendingUp className="h-4 w-4 text-sky-300" />
              Preference Score: {scoreFromTotals(totals)}
            </div>
          </div>
        </div>

        <div className="space-y-5 border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5">
          <div className="rounded-sm border border-[#d3dde4] bg-white p-4 shadow-sm">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {categories.map(category => {
                const meta = categoryMeta[category];
                const Icon = meta.icon;
                const rows = items.filter(item => item.category === category);
                const totalLikes = rows.reduce((sum, item) => sum + item.totalLikes, 0);
                const totalBookings = rows.reduce((sum, item) => sum + item.bookings, 0);
                const isActive = activeCategory === category;

                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setActiveCategory(category)}
                    className={`rounded-sm border bg-white p-5 text-left shadow-sm transition hover:border-[#264755] hover:shadow-md ${
                      isActive ? 'border-[#264755] ring-1 ring-[#264755]' : 'border-[#d5dee5]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className={`flex h-11 w-11 items-center justify-center rounded-sm border ${meta.color}`}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <ArrowRight className={`h-4 w-4 transition ${isActive ? 'text-[#264755]' : 'text-[#9aabb4]'}`} />
                    </div>
                    <div className="mt-4">
                      <h3 className="text-base font-semibold text-[#23404d]">{meta.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#657c88]">{meta.description}</p>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#edf1f4] pt-3 text-sm">
                      <div>
                        <p className="text-xs text-[#7b8f9c]">Saved</p>
                        <p className="font-semibold text-[#23404d]">{totalLikes.toLocaleString('en-IN')}</p>
                      </div>
                      <div>
                        <p className="text-xs text-[#7b8f9c]">Bookings</p>
                        <p className="font-semibold text-[#23404d]">{totalBookings.toLocaleString('en-IN')}</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
            {[
              { label: 'Saved Ticklist', value: totals.likes.toLocaleString('en-IN'), icon: Heart, color: 'text-rose-600', bg: 'bg-rose-50' },
              { label: 'Bookings From Preference', value: totals.bookings.toLocaleString('en-IN'), icon: Ticket, color: 'text-[#264755]', bg: 'bg-[#eef3f6]' },
              { label: 'Intent Score', value: totals.searches.toLocaleString('en-IN'), icon: Search, color: 'text-sky-600', bg: 'bg-sky-50' },
              { label: 'Repeat Users', value: totals.repeats.toLocaleString('en-IN'), icon: Users, color: 'text-emerald-600', bg: 'bg-emerald-50' },
            ].map(stat => {
              const Icon = stat.icon;
              return (
                <div key={stat.label} className="rounded-sm border border-[#d3dde4] bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#7b8f9c]">{stat.label}</p>
                      <p className={`mt-1 text-xl font-semibold ${stat.color}`}>{stat.value}</p>
                    </div>
                    <div className={`rounded-sm border border-[#dbe5eb] p-2.5 ${stat.bg}`}>
                      <Icon className={`h-5 w-5 ${stat.color}`} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <section className="overflow-hidden rounded-sm border border-[#d3dde4] bg-white shadow-sm xl:col-span-8">
              <div className="flex items-center justify-between border-b border-[#e2e8ec] bg-[#fbfcfd] px-4 py-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#213844]">{activeMeta.label}</h2>
                  <p className="mt-1 text-xs text-[#7b8f9c]">Search by listing, organizer, organizer email, city, or tag.</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadPreferences()}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-sm border border-[#d4dbe0] bg-white px-3 text-sm font-semibold text-[#506774] transition hover:bg-[#f6f9fb]"
                  >
                    <RefreshCcw className="h-4 w-4" />
                    Refresh
                  </button>
                  <select
                    value={pageSize}
                    onChange={event => setPageSize(Number(event.target.value) as 10 | 20 | 30 | 50)}
                    className="h-10 rounded-sm border border-[#d4dbe0] bg-white px-3 text-sm text-[#1f3644] outline-none transition focus:border-[#2b5263]"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={30}>30</option>
                    <option value={50}>50</option>
                  </select>
                </div>
              </div>

              <div className="border-b border-[#edf1f4] bg-white p-4">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_220px]">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={event => setSearchQuery(event.target.value)}
                      placeholder="Search listing, organizer, organizer email..."
                      className="h-12 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm text-[#1f3644] outline-none transition focus:border-[#2b5263]"
                    />
                  </div>
                  <div className="flex items-center gap-2 rounded-sm border border-[#d4dbe0] bg-[#f8fafc] px-3 text-sm text-[#455d69]">
                    <Mail className="h-4 w-4 text-[#7f96a2]" />
                    <span className="truncate">Backend connected</span>
                  </div>
                </div>
              </div>

              {error ? (
                <div className="border-b border-[#efc6c6] bg-[#fff5f5] px-4 py-3 text-sm text-[#af4242]">
                  {error}
                </div>
              ) : null}

              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-[#fbfcfd] text-[#213844]">
                    <tr className="border-b border-[#e2e8ec]">
                      <th className="px-3 py-4 font-semibold">Rank</th>
                      <th className="px-3 py-4 font-semibold">{activeMeta.title} Listing</th>
                      <th className="px-3 py-4 font-semibold">Organizer Email</th>
                      <th className="px-3 py-4 font-semibold">City</th>
                      <th className="px-3 py-4 font-semibold">Saved</th>
                      <th className="px-3 py-4 font-semibold">Bookings</th>
                      <th className="px-3 py-4 font-semibold">Conversion</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-14 text-center text-sm text-[#657c88]">
                          <span className="inline-flex items-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Loading preferences...
                          </span>
                        </td>
                      </tr>
                    ) : categoryItems.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-14 text-center text-sm text-[#657c88]">
                          No preference signals found for this filter.
                        </td>
                      </tr>
                    ) : (
                      categoryItems.map((item, index) => (
                        <tr key={`${item.category}-${item.id}`} className="border-b border-[#edf1f4] align-top hover:bg-[#fafcfd]">
                          <td className="px-3 py-4 font-semibold text-[#24404d]">#{index + 1}</td>
                          <td className="px-3 py-4">
                            <div className="font-semibold text-[#23404d]">{item.name}</div>
                            <div className="mt-1 text-xs text-[#7b8f9c]">{item.organizer}</div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {item.tags.map(tag => (
                                <span key={tag} className="rounded-sm bg-[#eef3f6] px-2 py-0.5 text-[11px] font-semibold text-[#506774]">
                                  {tag}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-3 py-4 text-[#405864]">
                            <span className="inline-flex items-center gap-1">
                              <Building2 className="h-3.5 w-3.5 text-[#7f96a2]" />
                              {item.organizerEmail || '-'}
                            </span>
                          </td>
                          <td className="px-3 py-4 text-[#405864]">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-[#7f96a2]" />
                              {item.city || '-'}
                            </span>
                          </td>
                          <td className="px-3 py-4 font-semibold text-[#23404d]">{item.totalLikes.toLocaleString('en-IN')}</td>
                          <td className="px-3 py-4 text-[#405864]">{item.bookings.toLocaleString('en-IN')}</td>
                          <td className="px-3 py-4">
                            <div className="font-semibold text-[#23404d]">{item.conversionRate}%</div>
                            {item.rating > 0 ? (
                              <div className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#7b8f9c]">
                                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                                {item.rating}
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <aside className="space-y-5 xl:col-span-4">
              <div className="rounded-sm border border-[#d3dde4] bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center gap-2 border-b border-[#edf1f4] pb-3">
                  <Compass className="h-4 w-4 text-[#264755]" />
                  <h3 className="text-sm font-semibold text-[#213844]">Top Backend Intent</h3>
                </div>
                <div className="space-y-3">
                  {topSearchTerms.length === 0 ? (
                    <div className="text-sm text-[#718794]">No intent rows yet.</div>
                  ) : (
                    topSearchTerms.map(term => (
                      <div key={`${term.category}-${term.term}`} className="flex items-center justify-between gap-3 text-sm">
                        <div>
                          <p className="font-semibold text-[#23404d]">{term.term}</p>
                          <p className="mt-1 text-xs text-[#7b8f9c]">{term.category}</p>
                        </div>
                        <span className="rounded-sm bg-[#eef3f6] px-2 py-1 text-xs font-semibold text-[#506774]">
                          {term.count.toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-sm border border-[#d3dde4] bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center gap-2 border-b border-[#edf1f4] pb-3">
                  <TrendingUp className="h-4 w-4 text-[#264755]" />
                  <h3 className="text-sm font-semibold text-[#213844]">Signal Notes</h3>
                </div>
                <div className="space-y-3 text-sm text-[#405864]">
                  <p>Saved counts come from backend user likes across events, play, and dining.</p>
                  <p>Bookings and repeat users are joined from category booking tables. Intent score currently combines saves plus bookings until dedicated search analytics are stored.</p>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}
