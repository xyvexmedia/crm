'use client';

import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef, ReactNode } from 'react';
import {
  Client,
  Project,
  Payment,
  Expense,
  Invoice,
  AppNotification,
  CompanySettings,
  DashboardMetrics,
  ClientFinancialReport,
} from '@/types';
import { initialNotifications, initialSettings } from '@/lib/initial-data';
import { supabase } from '@/lib/supabase';
import { buildClientLedger } from '@/lib/monthly-billing';

interface DataContextType {
  clients: Client[];
  projects: Project[];
  payments: Payment[];
  expenses: Expense[];
  invoices: Invoice[];
  notifications: AppNotification[];
  settings: CompanySettings;
  metrics: DashboardMetrics;
  clientReports: ClientFinancialReport[];
  isLoading: boolean;
  isSupabaseConnected: boolean;
  getClientReport: (clientId: string) => ClientFinancialReport | undefined;
  
  // Client CRUD
  addClient: (client: Omit<Client, 'id' | 'created_at'>) => Promise<Client>;
  updateClient: (id: string, updates: Partial<Client>) => Promise<void>;
  deleteClient: (id: string) => Promise<void>;
  
  // Project CRUD
  addProject: (project: Omit<Project, 'id' | 'created_at'>) => Promise<Project>;
  updateProject: (id: string, updates: Partial<Project>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  
  // Payment CRUD
  addPayment: (payment: Omit<Payment, 'id' | 'created_at'>) => Promise<Payment>;
  updatePayment: (id: string, updates: Partial<Payment>) => Promise<void>;
  deletePayment: (id: string) => Promise<void>;
  
  // Expense CRUD
  addExpense: (expense: Omit<Expense, 'id' | 'created_at'>) => Promise<Expense>;
  updateExpense: (id: string, updates: Partial<Expense>) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  
  // Invoice CRUD
  addInvoice: (invoice: Omit<Invoice, 'id' | 'created_at'>) => Promise<Invoice>;
  updateInvoice: (id: string, updates: Partial<Invoice>) => Promise<void>;
  deleteInvoice: (id: string) => Promise<void>;
  
  // Notifications
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  
  // Settings
  updateSettings: (newSettings: Partial<CompanySettings>) => void;
  
  // Utilities
  clearAllData: () => Promise<void>;
  refreshData: () => Promise<void>;
  resetToSampleData: () => void;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

const STORAGE_KEYS = {
  CLIENTS: 'xyvex_clients',
  PROJECTS: 'xyvex_projects',
  PAYMENTS: 'xyvex_payments',
  EXPENSES: 'xyvex_expenses',
  INVOICES: 'xyvex_invoices',
  NOTIFICATIONS: 'xyvex_notifications',
  SETTINGS: 'xyvex_settings',
};

export const DataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Start with clean empty state (NO hardcoded demo data!)
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [settings, setSettings] = useState<CompanySettings>(initialSettings);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSupabaseConnected, setIsSupabaseConnected] = useState<boolean>(true);

  // Helper to persist to localStorage as offline cache
  const persist = (key: string, data: any) => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(key, JSON.stringify(data));
      }
    } catch (e) {
      console.error('Failed to persist to localStorage', e);
    }
  };

  // Show cached data immediately — no blank screen while Supabase fetches
  const loadFromCache = () => {
    if (typeof window === 'undefined') return;
    try {
      const sc   = localStorage.getItem(STORAGE_KEYS.CLIENTS);
      const sp   = localStorage.getItem(STORAGE_KEYS.PROJECTS);
      const spay = localStorage.getItem(STORAGE_KEYS.PAYMENTS);
      const se   = localStorage.getItem(STORAGE_KEYS.EXPENSES);
      const si   = localStorage.getItem(STORAGE_KEYS.INVOICES);
      if (sc)   setClients(JSON.parse(sc));
      if (sp)   setProjects(JSON.parse(sp));
      if (spay) setPayments(JSON.parse(spay));
      if (se)   setExpenses(JSON.parse(se));
      if (si)   setInvoices(JSON.parse(si));
    } catch (e) {
      console.warn('Cache read error:', e);
    }
  };

  // useCallback so realtime subscription always gets the latest reference (fixes stale closure)
  const loadData = useCallback(async (retries = 3) => {
    setIsLoading(true);
    try {
      const [
        { data: clientsData,  error: cErr },
        { data: projectsData, error: pErr },
        { data: paymentsData, error: payErr },
        { data: expensesData, error: expErr },
        { data: invoicesData, error: invErr },
      ] = await Promise.all([
        supabase.from('clients').select('*').order('created_at',    { ascending: false }),
        supabase.from('projects').select('*').order('created_at',   { ascending: false }),
        supabase.from('payments').select('*').order('payment_date', { ascending: false }),
        supabase.from('expenses').select('*').order('expense_date', { ascending: false }),
        supabase.from('invoices').select('*, items:invoice_items(*)').order('created_at', { ascending: false }),
      ]);

      if (!cErr && !pErr && !payErr && !expErr && !invErr) {
        setIsSupabaseConnected(true);
        const loadedClients  = (clientsData  as Client[])  || [];
        const loadedProjects = (projectsData as Project[]) || [];
        const loadedPayments = (paymentsData as Payment[]) || [];
        const loadedExpenses = (expensesData as Expense[]) || [];
        const loadedInvoices = (invoicesData as Invoice[]) || [];

        setClients(loadedClients);
        setProjects(loadedProjects);
        setPayments(loadedPayments);
        setExpenses(loadedExpenses);
        setInvoices(loadedInvoices);

        persist(STORAGE_KEYS.CLIENTS,  loadedClients);
        persist(STORAGE_KEYS.PROJECTS, loadedProjects);
        persist(STORAGE_KEYS.PAYMENTS, loadedPayments);
        persist(STORAGE_KEYS.EXPENSES, loadedExpenses);
        persist(STORAGE_KEYS.INVOICES, loadedInvoices);
      } else {
        // Retry on transient errors (slow mobile network)
        if (retries > 0) {
          console.warn(`Supabase fetch error — retrying (${retries} left)…`);
          setTimeout(() => loadData(retries - 1), 1500);
          return;
        }
        console.warn('Supabase fetch failed after retries — using cache');
        setIsSupabaseConnected(false);
        loadFromCache();
      }
    } catch (e) {
      if (retries > 0) {
        console.warn(`Supabase exception — retrying (${retries} left)…`, e);
        setTimeout(() => loadData(retries - 1), 1500);
        return;
      }
      console.error('Supabase connection failed — using cache:', e);
      setIsSupabaseConnected(false);
      loadFromCache();
    } finally {
      setIsLoading(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Ref so realtime callbacks always call the *latest* loadData (avoids stale closure)
  const loadDataRef = useRef(loadData);
  useEffect(() => { loadDataRef.current = loadData; }, [loadData]);

  useEffect(() => {
    // 1. Show cached data instantly (no blank flash on refresh)
    loadFromCache();

    // 2. Load settings
    if (typeof window !== 'undefined') {
      const storedSettings = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (storedSettings) {
        try { setSettings(JSON.parse(storedSettings)); } catch {}
      }
    }

    // 3. Fetch fresh data from Supabase
    loadData();

    // ── Supabase Realtime ─────────────────────────────────────────────────
    // loadDataRef.current ensures realtime callbacks always call latest fn
    const channel = supabase
      .channel('xyvex-crm-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clients' },       () => loadDataRef.current())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' },      () => loadDataRef.current())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' },      () => loadDataRef.current())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' },      () => loadDataRef.current())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' },      () => loadDataRef.current())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoice_items' }, () => loadDataRef.current())
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // CLIENT FINANCIAL REPORTS COMPUTATION
  const clientReports = useMemo<ClientFinancialReport[]>(() => {
    return clients.map((client) => {
      const clientProjects = projects.filter((p) => p.client_id === client.id);
      const clientPayments = payments.filter((p) => p.client_id === client.id);
      const amountReceived = clientPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

      // Month-wise ledger: retainers are billed every month, one-time work once
      const ledger = buildClientLedger(client, clientProjects, clientPayments);
      const totalBudget = ledger.billedToDate;
      const pendingAmount = ledger.totalPending;

      // Client Expenses = Money spent specifically for this client
      const specificExpenses = expenses.filter((e) => e.client_id === client.id);
      const clientExpensesTotal = specificExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);

      // Client Profit = Amount Received - Client Expenses (NEVER unpaid budget!)
      const clientProfit = amountReceived - clientExpensesTotal;
      const profitMargin = amountReceived > 0 ? (clientProfit / amountReceived) * 100 : null;
      const paymentProgress = totalBudget > 0 ? Math.min(100, Math.round((amountReceived / totalBudget) * 100)) : (amountReceived > 0 ? 100 : 0);

      const isOverdue = ledger.isOverdue;

      return {
        client,
        totalBudget,
        amountReceived,
        pendingAmount,
        clientExpenses: clientExpensesTotal,
        clientProfit,
        profitMargin,
        paymentProgress,
        status: client.status,
        isOverdue,
        ledger,
        currentMonthPending: ledger.currentMonthPending,
        oldDues: ledger.oldDues,
      };
    });
  }, [clients, projects, payments, expenses]);

  const getClientReport = (clientId: string) => {
    return clientReports.find((r) => r.client.id === clientId);
  };

  // DASHBOARD METRICS COMPUTATION (DYNAMIC FROM DATABASE)
  const metrics = useMemo<DashboardMetrics>(() => {
    const totalRevenue = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const clientExpenses = expenses
      .filter((e) => e.client_id !== null && e.client_id !== undefined && e.client_id !== '')
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const companyExpenses = expenses
      .filter((e) => !e.client_id)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const totalExpenses = clientExpenses + companyExpenses;
    const netProfit = totalRevenue - totalExpenses;
    const pendingPayments = clientReports.reduce((sum, r) => sum + r.pendingAmount, 0);
    const profitMargin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;
    const activeProjects = projects.filter((p) => p.status === 'active').length;

    return {
      totalRevenue,
      totalExpenses,
      clientExpenses,
      companyExpenses,
      netProfit,
      pendingPayments,
      profitMargin,
      totalClients: clients.length,
      activeProjects,
      revenueGrowth: 18.4,
      expenseGrowth: 5.2,
    };
  }, [payments, expenses, clientReports, projects, clients]);

  // CLIENT CRUD
  const addClient = async (clientData: Omit<Client, 'id' | 'created_at'>): Promise<Client> => {
    let newClient: Client = {
      ...clientData,
      id: `c_${Date.now()}`,
      created_at: new Date().toISOString(),
    };

    try {
      const { data, error } = await supabase
        .from('clients')
        .insert([{
          name: clientData.name,
          company_name: clientData.company_name,
          contact_person: clientData.contact_person || null,
          phone: clientData.phone || null,
          email: clientData.email || null,
          whatsapp: clientData.whatsapp || null,
          location: clientData.location || clientData.address || null,
          address: clientData.location || clientData.address || null,
          status: clientData.status || 'active',
          total_budget: clientData.total_budget || 0,
          billing_date: clientData.billing_date || null,
          services: clientData.services || [],
          client_type: clientData.client_type || 'retainer',
          billing_day: clientData.billing_day || null,
          notes: clientData.notes || null,
        }])
        .select()
        .single();

      if (error || !data) throw new Error(error?.message || 'Could not save to database');
      newClient = data;
    } catch (e: any) {
      console.error('Supabase save failed:', e);
      throw new Error(`Not saved: ${e?.message || e}. Check your internet and try again.`);
    }

    const updated = [newClient, ...clients.filter(c => c.id !== newClient.id)];
    setClients(updated);
    persist(STORAGE_KEYS.CLIENTS, updated);

    const newNotif: AppNotification = {
      id: `notif_${Date.now()}`,
      title: 'New Client Onboarded',
      message: `${newClient.company_name} was added to client roster.`,
      type: 'info',
      is_read: false,
      created_at: new Date().toISOString(),
      link: `/clients/${newClient.id}`,
    };
    setNotifications((prev) => [newNotif, ...prev]);

    return newClient;
  };

  const updateClient = async (id: string, updates: Partial<Client>) => {
    try {
      const { error } = await supabase.from('clients').update(updates).eq('id', id);
      if (error) throw new Error(error.message);
    } catch (e: any) {
      console.error('Supabase update client error:', e);
      throw new Error(`Not saved: ${e?.message || e}`);
    }

    const updated = clients.map((c) => (c.id === id ? { ...c, ...updates, updated_at: new Date().toISOString() } : c));
    setClients(updated);
    persist(STORAGE_KEYS.CLIENTS, updated);
  };

  const deleteClient = async (id: string) => {
    try {
      const { error } = await supabase.from('clients').delete().eq('id', id);
      if (error) throw new Error(error.message);
    } catch (e: any) {
      console.error('Supabase delete client error:', e);
      throw new Error(`Not saved: ${e?.message || e}`);
    }

    const updated = clients.filter((c) => c.id !== id);
    setClients(updated);
    persist(STORAGE_KEYS.CLIENTS, updated);

    const updatedProjects = projects.filter((p) => p.client_id !== id);
    setProjects(updatedProjects);
    persist(STORAGE_KEYS.PROJECTS, updatedProjects);
  };

  // PROJECT CRUD
  const addProject = async (projectData: Omit<Project, 'id' | 'created_at'>): Promise<Project> => {
    let newProject: Project = {
      ...projectData,
      id: `p_${Date.now()}`,
      created_at: new Date().toISOString(),
    };

    try {
      const { data, error } = await supabase
        .from('projects')
        .insert([{
          client_id: projectData.client_id,
          name: projectData.name,
          service: projectData.service,
          budget: projectData.budget || 0,
          start_date: projectData.start_date || new Date().toISOString().split('T')[0],
          end_date: projectData.end_date || null,
          assigned_to: projectData.assigned_to || null,
          status: projectData.status || 'active',
          notes: projectData.notes || null,
        }])
        .select()
        .single();

      if (error || !data) throw new Error(error?.message || 'Could not save to database');
      newProject = data;
    } catch (e: any) {
      console.error('Supabase save failed:', e);
      throw new Error(`Not saved: ${e?.message || e}. Check your internet and try again.`);
    }

    const updated = [newProject, ...projects];
    setProjects(updated);
    persist(STORAGE_KEYS.PROJECTS, updated);
    return newProject;
  };

  const updateProject = async (id: string, updates: Partial<Project>) => {
    try {
      const { error } = await supabase.from('projects').update(updates).eq('id', id);
      if (error) throw new Error(error.message);
    } catch (e: any) {
      console.error('Supabase update project error:', e);
      throw new Error(`Not saved: ${e?.message || e}`);
    }

    const updated = projects.map((p) => (p.id === id ? { ...p, ...updates, updated_at: new Date().toISOString() } : p));
    setProjects(updated);
    persist(STORAGE_KEYS.PROJECTS, updated);
  };

  const deleteProject = async (id: string) => {
    try {
      const { error } = await supabase.from('projects').delete().eq('id', id);
      if (error) throw new Error(error.message);
    } catch (e: any) {
      console.error('Supabase delete project error:', e);
      throw new Error(`Not saved: ${e?.message || e}`);
    }

    const updated = projects.filter((p) => p.id !== id);
    setProjects(updated);
    persist(STORAGE_KEYS.PROJECTS, updated);
  };

  // PAYMENT CRUD (ACTUAL REVENUE)
  const addPayment = async (paymentData: Omit<Payment, 'id' | 'created_at'>): Promise<Payment> => {
    let newPayment: Payment = {
      ...paymentData,
      id: `pay_${Date.now()}`,
      created_at: new Date().toISOString(),
    };

    try {
      const { data, error } = await supabase
        .from('payments')
        .insert([{
          client_id: paymentData.client_id,
          project_id: paymentData.project_id || null,
          invoice_id: paymentData.invoice_id || null,
          amount: paymentData.amount,
          payment_type: paymentData.payment_type || 'partial',
          payment_method: paymentData.payment_method || 'UPI',
          payment_date: paymentData.payment_date || new Date().toISOString().split('T')[0],
          reference: paymentData.reference || null,
          receipt_url: paymentData.receipt_url || null,
          notes: paymentData.notes || null,
        }])
        .select()
        .single();

      if (error || !data) throw new Error(error?.message || 'Could not save to database');
      newPayment = data;
    } catch (e: any) {
      console.error('Supabase save failed:', e);
      throw new Error(`Not saved: ${e?.message || e}. Check your internet and try again.`);
    }

    const updated = [newPayment, ...payments];
    setPayments(updated);
    persist(STORAGE_KEYS.PAYMENTS, updated);

    const client = clients.find((c) => c.id === newPayment.client_id);
    const newNotif: AppNotification = {
      id: `notif_${Date.now()}`,
      title: 'Payment Received',
      message: `₹${newPayment.amount.toLocaleString('en-IN')} received from ${client?.company_name || 'Client'}.`,
      type: 'payment',
      is_read: false,
      created_at: new Date().toISOString(),
      link: '/payments',
    };
    setNotifications((prev) => [newNotif, ...prev]);

    return newPayment;
  };

  const updatePayment = async (id: string, updates: Partial<Payment>) => {
    try {
      const { error } = await supabase.from('payments').update(updates).eq('id', id);
      if (error) throw new Error(error.message);
    } catch (e: any) {
      console.error('Supabase update payment error:', e);
      throw new Error(`Not saved: ${e?.message || e}`);
    }

    const updated = payments.map((p) => (p.id === id ? { ...p, ...updates } : p));
    setPayments(updated);
    persist(STORAGE_KEYS.PAYMENTS, updated);
  };

  const deletePayment = async (id: string) => {
    try {
      const { error } = await supabase.from('payments').delete().eq('id', id);
      if (error) throw new Error(error.message);
    } catch (e: any) {
      console.error('Supabase delete payment error:', e);
      throw new Error(`Not saved: ${e?.message || e}`);
    }

    const updated = payments.filter((p) => p.id !== id);
    setPayments(updated);
    persist(STORAGE_KEYS.PAYMENTS, updated);
  };

  // EXPENSE CRUD
  const addExpense = async (expenseData: Omit<Expense, 'id' | 'created_at'>): Promise<Expense> => {
    let newExpense: Expense = {
      ...expenseData,
      id: `exp_${Date.now()}`,
      created_at: new Date().toISOString(),
    };

    try {
      const { data, error } = await supabase
        .from('expenses')
        .insert([{
          client_id: expenseData.client_id || null,
          project_id: expenseData.project_id || null,
          expense_type: expenseData.expense_type,
          category: expenseData.category,
          amount: expenseData.amount,
          vendor: expenseData.vendor || null,
          payment_method: expenseData.payment_method || 'UPI',
          expense_date: expenseData.expense_date || new Date().toISOString().split('T')[0],
          receipt_url: expenseData.receipt_url || null,
          notes: expenseData.notes || null,
        }])
        .select()
        .single();

      if (error || !data) throw new Error(error?.message || 'Could not save to database');
      newExpense = data;
    } catch (e: any) {
      console.error('Supabase save failed:', e);
      throw new Error(`Not saved: ${e?.message || e}. Check your internet and try again.`);
    }

    const updated = [newExpense, ...expenses];
    setExpenses(updated);
    persist(STORAGE_KEYS.EXPENSES, updated);

    if (newExpense.amount >= 10000) {
      const newNotif: AppNotification = {
        id: `notif_${Date.now()}`,
        title: 'High Expense Recorded',
        message: `₹${newExpense.amount.toLocaleString('en-IN')} logged under ${newExpense.category}.`,
        type: 'warning',
        is_read: false,
        created_at: new Date().toISOString(),
        link: '/expenses',
      };
      setNotifications((prev) => [newNotif, ...prev]);
    }

    return newExpense;
  };

  const updateExpense = async (id: string, updates: Partial<Expense>) => {
    try {
      const { error } = await supabase.from('expenses').update(updates).eq('id', id);
      if (error) throw new Error(error.message);
    } catch (e: any) {
      console.error('Supabase update expense error:', e);
      throw new Error(`Not saved: ${e?.message || e}`);
    }

    const updated = expenses.map((e) => (e.id === id ? { ...e, ...updates } : e));
    setExpenses(updated);
    persist(STORAGE_KEYS.EXPENSES, updated);
  };

  const deleteExpense = async (id: string) => {
    try {
      const { error } = await supabase.from('expenses').delete().eq('id', id);
      if (error) throw new Error(error.message);
    } catch (e: any) {
      console.error('Supabase delete expense error:', e);
      throw new Error(`Not saved: ${e?.message || e}`);
    }

    const updated = expenses.filter((e) => e.id !== id);
    setExpenses(updated);
    persist(STORAGE_KEYS.EXPENSES, updated);
  };

  // INVOICE CRUD
  const addInvoice = async (invoiceData: Omit<Invoice, 'id' | 'created_at'>): Promise<Invoice> => {
    let newInvoice: Invoice = {
      ...invoiceData,
      id: `inv_${Date.now()}`,
      created_at: new Date().toISOString(),
    };

    try {
      const { data, error } = await supabase
        .from('invoices')
        .insert([{
          client_id: invoiceData.client_id,
          invoice_number: invoiceData.invoice_number,
          invoice_date: invoiceData.invoice_date,
          due_date: invoiceData.due_date,
          subtotal: invoiceData.subtotal,
          tax: invoiceData.tax,
          discount: invoiceData.discount,
          total: invoiceData.total,
          status: invoiceData.status || 'draft',
          notes: invoiceData.notes || null,
        }])
        .select()
        .single();

      if (error || !data) throw new Error(error?.message || 'Could not save to database');
      {
        newInvoice = { ...data, items: invoiceData.items || [] };
        if (invoiceData.items && invoiceData.items.length > 0) {
          await supabase.from('invoice_items').insert(
            invoiceData.items.map((item) => ({
              invoice_id: data.id,
              description: item.description,
              quantity: item.quantity,
              rate: item.rate,
              amount: item.amount,
            }))
          );
        }
      }
    } catch (e: any) {
      console.error('Supabase save failed:', e);
      throw new Error(`Not saved: ${(e as any)?.message || e}. Check your internet and try again.`);
    }

    const updated = [newInvoice, ...invoices];
    setInvoices(updated);
    persist(STORAGE_KEYS.INVOICES, updated);
    return newInvoice;
  };

  const updateInvoice = async (id: string, updates: Partial<Invoice>) => {
    try {
      const { error } = await supabase.from('invoices').update(updates).eq('id', id);
      if (error) throw new Error(error.message);
    } catch (e: any) {
      console.error('Supabase update invoice error:', e);
      throw new Error(`Not saved: ${e?.message || e}`);
    }

    const updated = invoices.map((inv) => (inv.id === id ? { ...inv, ...updates } : inv));
    setInvoices(updated);
    persist(STORAGE_KEYS.INVOICES, updated);
  };

  const deleteInvoice = async (id: string) => {
    try {
      const { error } = await supabase.from('invoices').delete().eq('id', id);
      if (error) throw new Error(error.message);
    } catch (e: any) {
      console.error('Supabase delete invoice error:', e);
      throw new Error(`Not saved: ${e?.message || e}`);
    }

    const updated = invoices.filter((i) => i.id !== id);
    setInvoices(updated);
    persist(STORAGE_KEYS.INVOICES, updated);
  };

  // NOTIFICATIONS
  const markNotificationRead = (id: string) => {
    const updated = notifications.map((n) => (n.id === id ? { ...n, is_read: true } : n));
    setNotifications(updated);
    persist(STORAGE_KEYS.NOTIFICATIONS, updated);
  };

  const markAllNotificationsRead = () => {
    const updated = notifications.map((n) => ({ ...n, is_read: true }));
    setNotifications(updated);
    persist(STORAGE_KEYS.NOTIFICATIONS, updated);
  };

  // SETTINGS
  const updateSettings = (newSettings: Partial<CompanySettings>) => {
    const updated = { ...settings, ...newSettings };
    setSettings(updated);
    persist(STORAGE_KEYS.SETTINGS, updated);
  };

  // WIPE / PURGE ALL DATA (ZERO DEMO MODE)
  const clearAllData = async () => {
    try {
      await Promise.all([
        supabase.from('payments').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
        supabase.from('expenses').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
        supabase.from('invoice_items').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
        supabase.from('invoices').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
        supabase.from('projects').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
        supabase.from('clients').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
      ]);
    } catch (e) {
      console.warn('Supabase clear error:', e);
    }

    setClients([]);
    setProjects([]);
    setPayments([]);
    setExpenses([]);
    setInvoices([]);
    setNotifications([]);

    if (typeof window !== 'undefined') {
      localStorage.removeItem(STORAGE_KEYS.CLIENTS);
      localStorage.removeItem(STORAGE_KEYS.PROJECTS);
      localStorage.removeItem(STORAGE_KEYS.PAYMENTS);
      localStorage.removeItem(STORAGE_KEYS.EXPENSES);
      localStorage.removeItem(STORAGE_KEYS.INVOICES);
      localStorage.removeItem(STORAGE_KEYS.NOTIFICATIONS);
    }
  };

  const refreshData = async () => {
    await loadData();
  };

  const resetToSampleData = () => {
    // Deprecated sample data reset
    clearAllData();
  };

  return (
    <DataContext.Provider
      value={{
        clients,
        projects,
        payments,
        expenses,
        invoices,
        notifications,
        settings,
        metrics,
        clientReports,
        isLoading,
        isSupabaseConnected,
        getClientReport,
        addClient,
        updateClient,
        deleteClient,
        addProject,
        updateProject,
        deleteProject,
        addPayment,
        updatePayment,
        deletePayment,
        addExpense,
        updateExpense,
        deleteExpense,
        addInvoice,
        updateInvoice,
        deleteInvoice,
        markNotificationRead,
        markAllNotificationsRead,
        updateSettings,
        clearAllData,
        refreshData,
        resetToSampleData,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};
