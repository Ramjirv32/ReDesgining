'use client';

import React, { useState, useEffect } from 'react';
import { FileText, Download, Eye, FileCheck, HelpCircle, Loader2 } from 'lucide-react';
import { newAdminApi } from '../../../lib/api/admin';

interface Agreement {
  id: string;
  organizerId: string;
  orgName: string;
  version: string;
  status: string;
  signedAt: string;
  docType: string;
  category: string;
  signature: string;
  agreementPdfUrl: string;
}

export default function AgreementsPanel() {
  const [agreements, setAgreements] = useState<Agreement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAgreements();
  }, []);

  const fetchAgreements = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await newAdminApi.listAgreements();
      setAgreements(data);
    } catch (err: any) {
      console.error('Error fetching agreements:', err);
      setError(err?.message || 'Failed to load agreements.');
    } finally {
      setLoading(false);
    }
  };

  const handleView = (organizerId: string, category: string) => {
    const url = newAdminApi.getOrganizerAgreementPreviewUrl(organizerId, category);
    window.open(url, '_blank');
  };

  const handleDownload = (organizerId: string, category: string) => {
    const url = newAdminApi.getOrganizerAgreementPreviewUrl(organizerId, category);
    // Open in new tab which triggers PDF viewer with download option, or trigger direct download
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.download = `agreement_${organizerId}_${category}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">Agreements & Contracts</h1>
          <p className="text-zinc-500 text-sm">Download or review the generated PDF agreements for all active vendor partnerships.</p>
        </div>
        <button 
          onClick={fetchAgreements}
          className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white rounded-lg text-sm transition-colors shadow-sm font-semibold flex items-center gap-1.5"
        >
          Refresh List
        </button>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white border border-zinc-200 rounded-2xl shadow-sm">
          <Loader2 className="w-8 h-8 text-zinc-600 animate-spin mb-2" />
          <p className="text-zinc-500 text-sm font-medium">Fetching agreements...</p>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center py-16 bg-white border border-zinc-200 rounded-2xl shadow-sm text-center px-4">
          <HelpCircle className="w-10 h-10 text-red-500 mb-2" />
          <p className="text-zinc-800 font-semibold">{error}</p>
          <button 
            onClick={fetchAgreements}
            className="mt-4 px-4 py-2 bg-zinc-900 text-white text-xs font-bold rounded-lg hover:bg-zinc-800 transition"
          >
            Retry
          </button>
        </div>
      ) : agreements.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white border border-zinc-200 rounded-2xl shadow-sm text-center px-4">
          <FileText className="w-12 h-12 text-zinc-400 mb-3" />
          <p className="text-zinc-800 font-bold text-base">No Agreements Found</p>
          <p className="text-zinc-500 text-xs mt-1">There are no organizer setups submitted yet to display agreements.</p>
        </div>
      ) : (
        <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-sm">
          <table className="w-full text-sm text-left text-zinc-500">
            <thead className="text-xs text-zinc-700 uppercase bg-zinc-50 border-b border-zinc-100">
              <tr>
                <th className="px-6 py-4">Organizer</th>
                <th className="px-6 py-4">Contract Type</th>
                <th className="px-6 py-4">Version</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">Signed/Sent Date</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {agreements.map(a => (
                <tr key={a.id} className="hover:bg-zinc-50 transition-colors">
                  <td className="px-6 py-4 font-semibold text-zinc-900">{a.orgName}</td>
                  <td className="px-6 py-4 text-zinc-700">{a.docType}</td>
                  <td className="px-6 py-4 text-zinc-400 font-mono text-xs">{a.version}</td>
                  <td className="px-6 py-4">
                    {a.status === 'Signed' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700">
                        <FileCheck className="w-3.5 h-3.5" /> {a.status}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700">
                        <HelpCircle className="w-3.5 h-3.5" /> {a.status}
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-zinc-400">{a.signedAt}</td>
                  <td className="px-6 py-4 text-right space-x-2">
                    <button 
                      onClick={() => handleView(a.organizerId, a.category)}
                      className="p-1.5 border border-zinc-200 rounded-lg text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 transition-colors"
                      title="View Document"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => handleDownload(a.organizerId, a.category)}
                      className="p-1.5 border border-zinc-200 rounded-lg text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 transition-colors"
                      title="Download PDF"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
