import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Upload,
  Loader2,
  AlertCircle,
  CheckCircle2,
  XCircle,
  FileText,
  Download,
} from 'lucide-react';
import { adminApi, ApiBulkImportJob } from '../../services/api';

const TEMPLATE_COLUMNS = ['firstname', 'lastname', 'email', 'phone', 'role'];
const REQUIRED_COLUMNS = ['firstname', 'lastname', 'phone'];

// Minimal quote/comma-aware CSV parser, same reasoning as
// frontend/src/utils/csv.ts's parseCSV - no CSV-parsing library in this
// project either, and this only needs to read the header + a preview of
// rows before upload, not the real import (the server parses the real file).
const parseCSV = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const pushField = () => { row.push(field); field = ''; };
  const pushRow = () => { pushField(); rows.push(row); row = []; };
  const normalized = text.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized[i];
    if (inQuotes) {
      if (c === '"') {
        if (normalized[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      pushField();
    } else if (c === '\n') {
      pushRow();
    } else {
      field += c;
    }
  }
  if (field !== '' || row.length > 0) pushRow();
  return rows.filter(r => !(r.length === 1 && r[0] === ''));
};

// Mirrors frontend/src/features/admin/screens/BulkOperationsScreen.tsx
// (phone app, fixed for G10b earlier this session) - same real
// template/preview/import flow, same real backend job.
const BulkImport: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ file: File; headers: string[]; rows: string[][]; totalRows: number } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<ApiBulkImportJob | null>(null);
  const [jobDone, setJobDone] = useState(false);

  const pollJob = useCallback(async (jobId: number) => {
    try {
      const res = await adminApi.getBulkImportJob(jobId);
      if (res.success) {
        setJob(res.data);
        if (res.data.status !== 'processing') {
          setJobDone(true);
        }
      }
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    if (!job || jobDone) return;
    const t = setInterval(() => pollJob(job.id), 2000);
    return () => clearInterval(t);
  }, [job, jobDone, pollJob]);

  const handleDownloadTemplate = () => {
    const csv = TEMPLATE_COLUMNS.join(',') + '\n';
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'members_import_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    const text = await file.text();
    const parsed = parseCSV(text);
    if (parsed.length === 0) {
      setError('That file has no rows to import.');
      return;
    }
    const [headerRow, ...dataRows] = parsed;
    const lowerHeaders = headerRow.map(h => h.trim().toLowerCase());
    const missing = REQUIRED_COLUMNS.filter(c => !lowerHeaders.includes(c));
    if (missing.length > 0) {
      setError(`This file is missing required column(s): ${missing.join(', ')}.`);
      return;
    }
    setPending({ file, headers: headerRow, rows: dataRows.slice(0, 20), totalRows: dataRows.length });
  };

  const confirmImport = async () => {
    if (!pending) return;
    const { file } = pending;
    setPending(null);
    setUploading(true);
    setError(null);
    try {
      const res = await adminApi.uploadUsersCsv(file);
      if (res.success) {
        setJobDone(false);
        setJob(res.data);
      } else {
        throw new Error('Failed to start the import');
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Could not upload the file. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const results = job?.status === 'completed' ? job.results || [] : null;

  return (
    <div className="p-6 space-y-6 bg-gray-50 min-h-full">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center">
          <Upload className="w-6 h-6 mr-3 text-blue-600" />
          Bulk Import
        </h1>
        <p className="text-sm text-gray-600 mt-1">Import member accounts in bulk via CSV.</p>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
          <p className="text-red-700 text-sm">{error}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upload card */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-4">
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="w-full flex flex-col items-center justify-center gap-2 py-10 border-2 border-dashed border-gray-300 rounded-lg hover:border-blue-400 hover:bg-blue-50 transition-colors disabled:opacity-50"
          >
            <Upload className="w-8 h-8 text-blue-500" />
            <span className="text-sm font-semibold text-gray-700">{uploading ? 'Uploading...' : 'Choose CSV file'}</span>
            <span className="text-xs text-gray-500">up to 10 MB</span>
          </button>
          <input ref={fileInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleFilePick} />

          <div className="flex items-center justify-between p-4 bg-blue-50 rounded-lg border border-blue-100">
            <div>
              <div className="text-sm font-semibold text-gray-900">Import Template</div>
              <div className="text-xs text-gray-500">Get the correct column format</div>
            </div>
            <button onClick={handleDownloadTemplate} className="flex items-center gap-1 text-sm font-semibold text-blue-600 hover:text-blue-800">
              <Download className="w-4 h-4" /> Download
            </button>
          </div>

          <div className="text-xs text-gray-500 space-y-1 pt-2 border-t border-gray-100">
            <p><strong>Required:</strong> firstname, lastname, phone</p>
            <p><strong>Optional:</strong> email, role</p>
            <p>Each row creates a new account with a generated temporary password, shown once the import finishes.</p>
          </div>
        </div>

        {/* Job progress / results card */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
          {!job ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-gray-400 py-10">
              <FileText className="w-10 h-10 mb-2" />
              <p className="text-sm">No import running</p>
            </div>
          ) : job.status === 'processing' ? (
            <div className="flex flex-col items-center justify-center py-10 gap-3">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
              <p className="text-sm text-gray-600">Processing {job.processed} of {job.total}...</p>
            </div>
          ) : job.status === 'failed' ? (
            <div className="flex flex-col items-center justify-center py-10 gap-2 text-center">
              <XCircle className="w-8 h-8 text-red-500" />
              <p className="text-sm font-medium text-red-700">Import failed</p>
              <p className="text-xs text-gray-500">{job.error}</p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-green-600" />
                <p className="text-sm font-semibold text-gray-900">{job.success_count} of {job.total} row(s) imported</p>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-gray-100 border border-gray-200 rounded-lg">
                {results?.map(r => (
                  <div key={r.row} className="p-3 flex items-start justify-between gap-2 text-sm">
                    <div>
                      <div className="font-medium text-gray-900">{r.firstname} {r.lastname}</div>
                      {r.success ? (
                        <div className="text-xs text-gray-500">@{r.user_name}{r.temp_password ? ` - temp password: ${r.temp_password}` : ''}</div>
                      ) : (
                        <div className="text-xs text-red-600">{r.error}</div>
                      )}
                    </div>
                    {r.success
                      ? <CheckCircle2 className="w-4 h-4 text-green-500 flex-shrink-0 mt-0.5" />
                      : <XCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />}
                  </div>
                ))}
              </div>
              <p className="text-xs text-gray-400">Temporary passwords are shown only once - write them down now.</p>
            </div>
          )}
        </div>
      </div>

      {/* Preview modal */}
      {pending && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-end sm:items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="font-bold text-gray-900">Preview Import</h3>
              <p className="text-xs text-gray-500 mt-1">{pending.file.name} - {pending.totalRows} row{pending.totalRows === 1 ? '' : 's'}</p>
            </div>
            <div className="flex-1 overflow-auto p-4">
              <table className="min-w-full text-xs">
                <thead>
                  <tr className="bg-gray-50">
                    {pending.headers.map((h, i) => (
                      <th key={i} className="px-3 py-2 text-left font-semibold text-gray-500 uppercase">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {pending.rows.map((row, ri) => (
                    <tr key={ri}>
                      {row.map((cell, ci) => (
                        <td key={ci} className="px-3 py-2 text-gray-700 whitespace-nowrap">{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {pending.totalRows > pending.rows.length && (
                <p className="text-xs text-gray-400 mt-2">...and {pending.totalRows - pending.rows.length} more rows in the file</p>
              )}
            </div>
            <div className="px-6 py-4 border-t border-gray-200 space-y-3">
              <p className="text-xs text-gray-500">Every row creates a new account with a generated password. This cannot be undone in bulk.</p>
              <div className="flex gap-3">
                <button onClick={() => setPending(null)} className="flex-1 py-2.5 rounded-lg border border-gray-300 text-gray-700 font-semibold hover:bg-gray-50">
                  Cancel
                </button>
                <button onClick={confirmImport} className="flex-1 py-2.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700">
                  Import {pending.totalRows} Row{pending.totalRows === 1 ? '' : 's'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BulkImport;
