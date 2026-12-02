'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Save,
  Briefcase,
  Calendar,
  FileText,
  User,
  IndianRupee,
  Layers,
} from 'lucide-react';
import { AppLayout } from '@/components/layout/AppLayout';
import { useData } from '@/context/data-context';
import { ProjectStatus } from '@/types';
import { formatCurrency } from '@/lib/formatters';

const SERVICES = [
  'Meta Ads',
  'Google Ads',
  'SEO',
  'Social Media',
  'Website',
  'Poster Design',
  'Video Production',
  'Design',
  'CRM',
  'Other',
];

export default function EditProjectPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const projectId = (params?.id as string) || searchParams?.get('id') || '';
  const { projects, clients, payments, updateProject } = useData();

  const project = projects.find((p) => p.id === projectId);
  const client = project ? clients.find((c) => c.id === project.client_id) : null;
  const totalCollected = project
    ? payments
        .filter((p) => p.project_id === project.id)
        .reduce((sum, p) => sum + Number(p.amount || 0), 0)
    : 0;

  const [name, setName] = useState('');
  const [service, setService] = useState('');
  const [budget, setBudget] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('active');
  const [notes, setNotes] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Only re-sync the form when we switch to a different project (or it
  // first loads) — not on every background data refresh, so an in-progress
  // edit is never clobbered by a realtime refetch.
  useEffect(() => {
    if (project) {
      setName(project.name);
      setService(project.service);
      setBudget(project.budget != null ? project.budget.toString() : '');
      setStartDate(project.start_date || '');
      setEndDate(project.end_date || '');
      setAssignedTo(project.assigned_to || '');
      setStatus(project.status);
      setNotes(project.notes || '');
    }
  }, [project?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!project) {
    return (
      <AppLayout>
        <div className="text-center py-20 text-zinc-400">
          Project not found.
          <Link href="/projects" className="glass-button-primary mt-4 text-xs py-2 px-4 block w-max mx-auto">
            Back to Projects
          </Link>
        </div>
      </AppLayout>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Project Name is required.');
      return;
    }

    const parsedBudget = Number(budget);
    const budgetValue = budget.trim() === '' || Number.isNaN(parsedBudget)
      ? (project.budget ?? 0)
      : parsedBudget;

    setLoading(true);
    setError('');

    try {
      await updateProject(project.id, {
        name: trimmedName,
        service: service.trim() || project.service,
        budget: budgetValue,
        start_date: startDate || project.start_date,
        end_date: endDate || undefined,
        assigned_to: assignedTo.trim() || undefined,
        status,
        notes: notes.trim() || undefined,
      });
      router.push(`/projects/detail?id=${project.id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to update project');
      setLoading(false);
    }
  };

  return (
    <AppLayout>
      <div className="max-w-xl mx-auto pb-24 sm:pb-12 space-y-4">
        {/* Navigation Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <Link
              href={`/projects/detail?id=${project.id}`}
              className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white flex items-center justify-center transition active:scale-95"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                Edit Project
              </h1>
              <p className="text-xs text-zinc-400">
                {project.name}
                {client ? ` • ${client.company_name}` : ''}
              </p>
            </div>
          </div>
        </div>

        {error && (
          <div className="p-3 text-xs rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="bg-[#141419] border border-white/10 rounded-2xl p-4 sm:p-6 shadow-xl space-y-4 text-xs">
            {/* Project Name */}
            <div>
              <label className="block text-zinc-300 mb-1.5 font-semibold">
                Project Name <span className="text-[#e11d48]">*</span>
              </label>
              <div className="relative flex items-center">
                <Briefcase className="w-4 h-4 text-zinc-500 absolute left-3.5 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="glass-input glass-input-with-icon !py-2.5 text-sm font-medium"
                />
              </div>
            </div>

            {/* Service & Assigned To */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-zinc-300 mb-1.5 font-semibold">Service Category</label>
                <div className="relative flex items-center">
                  <Layers className="w-4 h-4 text-zinc-500 absolute left-3.5 pointer-events-none z-10" />
                  <select
                    value={SERVICES.includes(service) ? service : 'Other'}
                    onChange={(e) => setService(e.target.value)}
                    className="glass-input glass-input-with-icon !py-2.5 text-sm bg-[#1a1a1e] text-white w-full"
                  >
                    {SERVICES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-zinc-300 mb-1.5 font-semibold">Assigned To</label>
                <div className="relative flex items-center">
                  <User className="w-4 h-4 text-zinc-500 absolute left-3.5 pointer-events-none" />
                  <input
                    type="text"
                    value={assignedTo}
                    onChange={(e) => setAssignedTo(e.target.value)}
                    placeholder="Salih (Lead)"
                    className="glass-input glass-input-with-icon !py-2.5 text-sm font-medium"
                  />
                </div>
              </div>
            </div>

            {/* Budget */}
            <div>
              <label className="block text-zinc-300 mb-1.5 font-semibold">Project Budget (₹)</label>
              <div className="relative flex items-center">
                <IndianRupee className="w-4 h-4 text-zinc-500 absolute left-3.5 pointer-events-none" />
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="30000"
                  className="glass-input glass-input-with-icon !py-2.5 text-sm font-mono text-white"
                />
              </div>
            </div>

            {/* Start & Due Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-zinc-300 mb-1.5 font-semibold">Start Date</label>
                <div className="relative flex items-center">
                  <Calendar className="w-4 h-4 text-zinc-500 absolute left-3.5 pointer-events-none" />
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="glass-input glass-input-with-icon !py-2.5 text-sm text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-zinc-300 mb-1.5 font-semibold">Target Due Date</label>
                <div className="relative flex items-center">
                  <Calendar className="w-4 h-4 text-zinc-500 absolute left-3.5 pointer-events-none" />
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="glass-input glass-input-with-icon !py-2.5 text-sm text-white"
                  />
                </div>
              </div>
            </div>

            {/* Status */}
            <div>
              <label className="block text-zinc-300 mb-1.5 font-semibold">Project Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="glass-input !py-2.5 text-sm bg-[#1a1a1e] text-white capitalize w-full"
              >
                <option value="planning">Planning</option>
                <option value="active">Active</option>
                <option value="on_hold">On Hold</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-zinc-300 mb-1.5 font-semibold">Notes & Scope</label>
              <div className="relative">
                <FileText className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3 pointer-events-none" />
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Key deliverables, campaign targets, asset links..."
                  className="glass-input !pl-10 !py-2.5 text-xs resize-none w-full"
                />
              </div>
            </div>

            {/* Read-only financial notice */}
            <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/[0.06] text-xs text-zinc-400 space-y-1.5 font-mono">
              <p className="text-[10px] font-sans text-zinc-500 uppercase tracking-wider font-semibold">
                Auto-Calculated (Read-only)
              </p>
              <div className="flex justify-between">
                <span className="font-sans">Total Collected:</span>
                <span className="text-emerald-400 font-bold">{formatCurrency(totalCollected)}</span>
              </div>
            </div>
          </div>

          <div className="pt-2 flex items-center gap-3">
            <Link
              href={`/projects/detail?id=${project.id}`}
              className="w-1/3 py-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 text-xs font-semibold text-center transition"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={loading}
              className="w-2/3 py-3 rounded-xl bg-gradient-to-r from-[#991b1b] via-[#881337] to-[#e11d48] hover:brightness-110 active:scale-[0.98] text-white text-xs font-bold shadow-[0_4px_20px_rgba(225,29,72,0.35)] transition flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Save className="w-4 h-4 stroke-[2.5]" />
              <span>{loading ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </AppLayout>
  );
}
