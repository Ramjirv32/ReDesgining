'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Music, Gamepad2, Utensils, ChevronRight, Search, Download,
  Loader2, AlertCircle, CheckCircle
} from 'lucide-react';
import { authedAdminFetch } from '@/lib/api/admin';

type Step = 'categories' | 'organizers' | 'items' | 'generating';

interface Category {
  id: string;
  title: string;
  description: string;
  color: string;
  icon: string;
}

interface Organizer {
  id: string;
  name: string;
  email: string;
}

interface Item {
  id: string;
  name: string;
  date: string;
  time: string;
  booking_count: number;
  gross_amount: number;
  net_amount: number;
}

const categoryIcons = {
  Music: Music,
  Gamepad2: Gamepad2,
  Utensils: Utensils,
};

export default function TaxPDFDownloadsPanel() {
  const [step, setStep] = useState<Step>('categories');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedOrganizer, setSelectedOrganizer] = useState<Organizer | null>(null);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [organizers, setOrganizers] = useState<Organizer[]>([]);
  const [items, setItems] = useState<Item[]>([]);

  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const PAGE_SIZE = 10;

  // Fetch categories on mount
  useEffect(() => {
    fetchCategories();
  }, []);

  const fetchCategories = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await authedAdminFetch('/backend/api/admin/tax-pdf/categories');
      const data = await response.json();
      setCategories(data.categories || []);
    } catch (err) {
      setError('Failed to load categories');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectCategory = async (categoryId: string) => {
    setSelectedCategory(categoryId);
    setSelectedOrganizer(null);
    setSelectedItem(null);
    setOrganizers([]);
    setItems([]);
    setSearchQuery('');
    setCurrentPage(1);
    setError(null);

    // Fetch organizers for this category
    setLoading(true);
    try {
      const response = await authedAdminFetch(`/backend/api/admin/tax-pdf/organizers?category=${categoryId}`);
      const data = await response.json();
      setOrganizers(data.organizers || []);
      setStep('organizers');
    } catch (err) {
      setError('Failed to load organizers');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectOrganizer = async (org: Organizer) => {
    setSelectedOrganizer(org);
    setSelectedItem(null);
    setItems([]);
    setCurrentPage(1);
    setError(null);

    // Fetch items for this organizer
    setLoading(true);
    try {
      const response = await authedAdminFetch(
        `/backend/api/admin/tax-pdf/items?category=${selectedCategory}&organizer_id=${org.id}`
      );
      const data = await response.json();
      setItems(data.items || []);
      setStep('items');
    } catch (err) {
      setError('Failed to load items');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleGeneratePDF = async (item: Item) => {
    if (!selectedCategory || !selectedOrganizer) {
      setError('Invalid selection');
      return;
    }

    setSelectedItem(item);
    setStep('generating');
    setError(null);
    setSuccessMessage(null);

    try {
      const response = await authedAdminFetch('/backend/api/admin/tax-pdf/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: selectedCategory,
          organizer_id: selectedOrganizer.id,
          item_id: item.id,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      // Get filename from Content-Disposition header
      const contentDisposition = response.headers.get('content-disposition');
      let filename = `${item.name}_${new Date().toISOString().split('T')[0]}.pdf`;
      if (contentDisposition) {
        const filenamePart = contentDisposition.split('filename="')[1]?.split('"')[0];
        if (filenamePart) filename = filenamePart;
      }

      // Download the PDF
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      setSuccessMessage(`PDF downloaded successfully: ${filename}`);
      setTimeout(() => setStep('items'), 2000);
    } catch (err) {
      setError(`Failed to generate PDF: ${err instanceof Error ? err.message : 'Unknown error'}`);
      setStep('items');
    }
  };

  const handleBack = () => {
    if (step === 'organizers') {
      setStep('categories');
      setSelectedCategory(null);
      setCurrentPage(1);
    } else if (step === 'items') {
      setStep('organizers');
      setSelectedOrganizer(null);
      setCurrentPage(1);
    }
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  const filteredOrganizers = useMemo(() =>
    organizers.filter((org) =>
      org.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      org.email.toLowerCase().includes(searchQuery.toLowerCase())
    ),
    [organizers, searchQuery]
  );

  const totalOrganizerPages = Math.max(1, Math.ceil(filteredOrganizers.length / PAGE_SIZE));
  const startOrganizerIndex = (currentPage - 1) * PAGE_SIZE;
  const paginatedOrganizers = filteredOrganizers.slice(startOrganizerIndex, startOrganizerIndex + PAGE_SIZE);

  const filteredItems = items.filter((item) =>
    item.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold text-zinc-900">Tax PDF Downloads</h1>
        <p className="text-zinc-500 text-sm">Generate tax reports for events, plays, and dining venues.</p>
      </div>

      {error && (
        <div className="mb-6 bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-red-800 font-medium">Error</p>
            <p className="text-red-700 text-sm">{error}</p>
          </div>
        </div>
      )}

      {successMessage && (
        <div className="mb-6 bg-emerald-50 border border-emerald-200 rounded-lg p-4 flex items-start gap-3">
          <CheckCircle className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-emerald-800 font-medium">Success</p>
            <p className="text-emerald-700 text-sm">{successMessage}</p>
          </div>
        </div>
      )}

      {step === 'categories' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => handleSelectCategory(cat.id)}
              disabled={loading}
              className="group border border-[#d4dbe0] bg-white rounded-2xl p-5 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#2b5263] hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#264755] text-white shadow-sm">
                    {React.createElement(categoryIcons[cat.icon as keyof typeof categoryIcons] || Music, { className: 'w-4 h-4' })}
                  </div>
                  <h3 className="text-base font-bold text-zinc-900">{cat.title}</h3>
                </div>
                <ChevronRight className="h-4 w-4 text-zinc-400 transition-group-hover:text-[#264755]" />
              </div>
              <p className="text-sm text-zinc-600 leading-relaxed">{cat.description}</p>
            </button>
          ))}
        </div>
      )}

      {step === 'organizers' && selectedCategory && (
        <div className="space-y-4">
          <button
            onClick={handleBack}
            className="inline-flex h-10 items-center justify-center rounded-sm bg-[#264755] px-4 text-sm font-semibold text-white transition hover:bg-[#203e4b]"
          >
            ← Back to Categories
          </button>

          <div className="bg-white border border-[#d4dbe0] rounded-2xl shadow-sm overflow-hidden">
            <div className="border-b border-[#d4dbe0] px-5 py-4">
              <h2 className="text-xl font-bold text-zinc-900">Select Organizer</h2>
            </div>

            <div className="p-5">
              <div className="mb-5">
                <div className="relative">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-zinc-400" />
                  <input
                    type="text"
                    placeholder="Search organizers by name or email..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full rounded-xl border border-[#d4dbe0] bg-white pl-9 pr-4 py-2.5 text-sm text-zinc-800 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#264755]/20"
                  />
                </div>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-8 h-8 text-[#264755] animate-spin" />
                </div>
              ) : filteredOrganizers.length === 0 ? (
                <p className="text-center text-zinc-500 py-8 text-sm">No organizers found</p>
              ) : (
                <>
                  <div className="overflow-hidden rounded-xl border border-[#d4dbe0]">
                    <table className="w-full border-collapse text-left text-sm text-zinc-700">
                      <thead className="bg-zinc-50 text-xs uppercase tracking-[0.08em] text-zinc-600">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Organizer</th>
                          <th className="px-4 py-3 font-semibold">Email</th>
                          <th className="px-4 py-3 text-right font-semibold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e7ebee] bg-white">
                        {paginatedOrganizers.map((org) => (
                          <tr key={org.id} className="hover:bg-zinc-50 transition-colors">
                            <td className="px-4 py-3 font-semibold text-zinc-900">{org.name}</td>
                            <td className="px-4 py-3 text-zinc-600">{org.email}</td>
                            <td className="px-4 py-3 text-right">
                              <button
                                onClick={() => handleSelectOrganizer(org)}
                                className="inline-flex h-9 items-center justify-center rounded-sm bg-[#264755] px-3.5 text-xs font-semibold text-white transition hover:bg-[#203e4b]"
                              >
                                Select
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-4 flex flex-col gap-3 border-t border-[#d4dbe0] pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-zinc-500">
                      Showing {filteredOrganizers.length === 0 ? 0 : startOrganizerIndex + 1} - {Math.min(startOrganizerIndex + PAGE_SIZE, filteredOrganizers.length)} of {filteredOrganizers.length}
                    </p>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                        disabled={currentPage === 1}
                        className="inline-flex h-9 items-center justify-center rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Previous
                      </button>

                      <div className="inline-flex items-center rounded-sm border border-[#d4dbe0] bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-700">
                        Page {currentPage} / {totalOrganizerPages}
                      </div>

                      <button
                        onClick={() => setCurrentPage((page) => Math.min(totalOrganizerPages, page + 1))}
                        disabled={currentPage >= totalOrganizerPages}
                        className="inline-flex h-9 items-center justify-center rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {step === 'items' && selectedOrganizer && (
        <div className="space-y-4">
          <button
            onClick={handleBack}
            className="inline-flex h-10 items-center justify-center rounded-sm bg-[#264755] px-4 text-sm font-semibold text-white transition hover:bg-[#203e4b]"
          >
            ← Back to Organizers
          </button>

          <div className="bg-white border border-[#d4dbe0] rounded-2xl p-5 shadow-sm">
            <h2 className="text-xl font-bold text-zinc-900 mb-1">{selectedOrganizer.name}</h2>
            <p className="text-sm text-zinc-500 mb-5">Select an item to generate tax PDF</p>

            <div className="mb-5">
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-zinc-400" />
                <input
                  type="text"
                  placeholder="Search items..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full rounded-xl border border-[#d4dbe0] bg-white pl-9 pr-4 py-2.5 text-sm text-zinc-800 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#264755]/20"
                />
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-8 h-8 text-[#264755] animate-spin" />
              </div>
            ) : filteredItems.length === 0 ? (
              <p className="text-center text-zinc-500 py-8 text-sm">No items found</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-[#d4dbe0] bg-white p-4 shadow-sm transition hover:border-[#2b5263] hover:shadow-md"
                  >
                    <h3 className="text-base font-bold text-zinc-900 mb-3">{item.name}</h3>

                    <div className="space-y-2 text-sm text-zinc-600 mb-4">
                      <p>📅 Date: <span className="font-medium text-zinc-700">{new Date(item.date).toLocaleDateString()}</span></p>
                      <p>⏰ Time: <span className="font-medium text-zinc-700">{item.time}</span></p>
                      <p>📊 Bookings: <span className="font-bold text-zinc-900">{item.booking_count}</span></p>
                      <p>💰 Gross: <span className="font-bold text-emerald-600">₹{item.gross_amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span></p>
                      <p>📈 Net: <span className="font-bold text-[#264755]">₹{item.net_amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span></p>
                    </div>

                    <button
                      onClick={() => handleGeneratePDF(item)}
                      disabled={selectedItem?.id === item.id}
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-sm bg-[#264755] px-4 text-sm font-semibold text-white transition hover:bg-[#203e4b] disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      <Download className="w-4 h-4" />
                      Generate PDF
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {step === 'generating' && (
        <div className="flex min-h-[260px] items-center justify-center">
          <div className="rounded-2xl border border-[#d4dbe0] bg-white p-8 text-center shadow-sm">
            <div className="mb-4 flex justify-center">
              <Loader2 className="h-10 w-10 animate-spin text-[#264755]" />
            </div>
            <p className="text-lg font-bold text-zinc-900">Generating PDF...</p>
            <p className="mt-2 text-sm text-zinc-500">Please wait while we prepare your tax report</p>
          </div>
        </div>
      )}
    </div>
  );
}
