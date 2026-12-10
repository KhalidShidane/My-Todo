import { useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Banknote, CircleDollarSign, Plus, Trash2, WalletCards } from 'lucide-react';
import { Button, Card, Field, Input, Select, Skeleton } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { apiClient, errorMessage } from '@/services/apiClient';
import { toastShown } from '@/state/toastSlice';

const CURRENCIES = [
  { value: 'USD', label: 'USD — US Dollar' },
  { value: 'SOS', label: 'SOS — Somali Shilling' },
  { value: 'KES', label: 'KES — Kenyan Shilling' },
];

const rowKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const formatMoney = (amount, currency) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency, maximumFractionDigits: 2,
}).format(amount);

function allocationFromApi(item) {
  return { key: item.id ?? item._id ?? rowKey(), name: item.name ?? '', amount: String(item.amount ?? 0) };
}

export function BudgetPage() {
  const dispatch = useDispatch();
  const [values, setValues] = useState({ income: '', currency: 'USD', allocations: [] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [validationError, setValidationError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiClient.get('/budget').then(({ data }) => {
      if (!active) return;
      setValues({
        income: String(data.data.income ?? 0),
        currency: data.data.currency ?? 'USD',
        allocations: (data.data.allocations ?? []).map(allocationFromApi),
      });
    }).catch((requestError) => {
      if (active) setError(errorMessage(requestError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [reload]);

  const totalIncome = Number(values.income) || 0;
  const totalPlanned = useMemo(
    () => values.allocations.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
    [values.allocations],
  );
  const remaining = totalIncome - totalPlanned;
  const plannedPercent = totalIncome > 0 ? Math.min(100, Math.round(totalPlanned * 100 / totalIncome)) : totalPlanned > 0 ? 100 : 0;

  const changeAllocation = (key, field, value) => {
    setValues((current) => ({
      ...current,
      allocations: current.allocations.map((item) => item.key === key ? { ...item, [field]: value } : item),
    }));
    setValidationError('');
  };

  const save = async (event) => {
    event.preventDefault();
    const income = Number(values.income);
    if (!Number.isFinite(income) || income < 0 || income > 999_999_999_999) {
      setValidationError('Enter a valid total income amount.');
      return;
    }
    const allocations = values.allocations.filter((item) => item.name.trim() || item.amount !== '');
    if (allocations.some((item) => !item.name.trim() || !Number.isFinite(Number(item.amount)) || Number(item.amount) < 0)) {
      setValidationError('Give every spending line a name and a valid amount.');
      return;
    }

    setSaving(true);
    setValidationError('');
    try {
      const { data } = await apiClient.put('/budget', {
        income,
        currency: values.currency,
        allocations: allocations.map(({ name, amount }) => ({ name: name.trim(), amount: Number(amount) })),
      });
      setValues({
        income: String(data.data.income ?? 0),
        currency: data.data.currency ?? 'USD',
        allocations: (data.data.allocations ?? []).map(allocationFromApi),
      });
      dispatch(toastShown({ title: 'Budget saved', description: 'Your income and spending plan are up to date.', variant: 'success' }));
    } catch (requestError) {
      dispatch(toastShown({ title: 'Could not save budget', description: errorMessage(requestError), variant: 'destructive' }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Budget balance" description="Plan where your income will go and see what remains." />
      {loading ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" />
          <Skeleton className="h-72 lg:col-span-3" />
        </div>
      ) : error ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
          <p role="alert" className="text-small text-destructive-text">Could not load budget: {error}</p>
          <Button variant="outline" onClick={() => setReload((value) => value + 1)}>Try again</Button>
        </Card>
      ) : (
        <form onSubmit={save} noValidate className="flex flex-col gap-5">
          <section aria-label="Budget summary" className="grid gap-4 sm:grid-cols-3">
            <Card className="p-5">
              <p className="flex items-center gap-2 text-small text-muted-foreground"><Banknote className="size-4" /> Total income</p>
              <p className="mt-3 text-stat text-foreground tabular">{formatMoney(totalIncome, values.currency)}</p>
            </Card>
            <Card className="p-5">
              <p className="flex items-center gap-2 text-small text-muted-foreground"><WalletCards className="size-4" /> Planned spending</p>
              <p className="mt-3 text-stat text-foreground tabular">{formatMoney(totalPlanned, values.currency)}</p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="meter" aria-label="Planned share of income" aria-valuemin={0} aria-valuemax={100} aria-valuenow={plannedPercent}>
                <div className={`h-full rounded-full transition-all ${remaining < 0 ? 'bg-destructive' : 'bg-primary'}`} style={{ width: `${plannedPercent}%` }} />
              </div>
            </Card>
            <Card className="p-5">
              <p className="flex items-center gap-2 text-small text-muted-foreground"><CircleDollarSign className="size-4" /> {remaining < 0 ? 'Over budget' : 'Remaining'}</p>
              <p className={`mt-3 text-stat tabular ${remaining < 0 ? 'text-destructive-text' : 'text-success-text'}`}>{formatMoney(Math.abs(remaining), values.currency)}</p>
              {remaining < 0 && <p className="mt-1 text-xs text-destructive-text">Your planned spending is higher than your income.</p>}
            </Card>
          </section>

          <Card className="p-5 sm:p-6">
            <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-section-title text-foreground">Income</h2>
                <p className="mt-1 text-small text-muted-foreground">Enter the total money you received for this budget.</p>
              </div>
              <Field id="budget-currency" label="Currency">
                <Select id="budget-currency" value={values.currency} onChange={(event) => setValues((current) => ({ ...current, currency: event.target.value }))} options={CURRENCIES} className="sm:w-56" />
              </Field>
            </div>
            <Field id="budget-income" label="Total income" hint="The total amount available to plan.">
              <Input id="budget-income" type="number" inputMode="decimal" min="0" max="999999999999" step="0.01" value={values.income} onChange={(event) => { setValues((current) => ({ ...current, income: event.target.value })); setValidationError(''); }} placeholder="0.00" />
            </Field>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <h2 className="text-section-title text-foreground">Where the money will go</h2>
                <p className="mt-1 text-small text-muted-foreground">Add spending plans like rent, food, transport or savings.</p>
              </div>
              <Button type="button" variant="outline" onClick={() => setValues((current) => ({ ...current, allocations: [...current.allocations, { key: rowKey(), name: '', amount: '' }] }))}>
                <Plus /> Add spending line
              </Button>
            </div>
            {values.allocations.length === 0 ? (
              <p className="px-5 py-10 text-center text-small text-muted-foreground">No spending lines yet. Add the places you plan to spend your income.</p>
            ) : (
              <div className="divide-y divide-border">
                {values.allocations.map((item, index) => (
                  <div key={item.key} className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_200px_40px] sm:items-end">
                    <Field id={`budget-line-name-${item.key}`} label={index === 0 ? 'Spending place' : `Spending place ${index + 1}`}>
                      <Input id={`budget-line-name-${item.key}`} maxLength={100} value={item.name} onChange={(event) => changeAllocation(item.key, 'name', event.target.value)} placeholder="e.g. Rent" />
                    </Field>
                    <Field id={`budget-line-amount-${item.key}`} label="Planned amount">
                      <Input id={`budget-line-amount-${item.key}`} type="number" inputMode="decimal" min="0" max="999999999999" step="0.01" value={item.amount} onChange={(event) => changeAllocation(item.key, 'amount', event.target.value)} placeholder="0.00" />
                    </Field>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${item.name || `spending line ${index + 1}`}`} onClick={() => setValues((current) => ({ ...current, allocations: current.allocations.filter((allocation) => allocation.key !== item.key) }))}>
                      <Trash2 />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border bg-muted/30 px-5 py-4">
              <div>
                <p className="text-small text-muted-foreground">Total planned</p>
                <p className="font-semibold text-foreground tabular">{formatMoney(totalPlanned, values.currency)}</p>
              </div>
              <div className="text-right">
                <p className="text-small text-muted-foreground">{remaining < 0 ? 'Over budget' : 'Left to allocate'}</p>
                <p className={`font-semibold tabular ${remaining < 0 ? 'text-destructive-text' : 'text-success-text'}`}>{formatMoney(Math.abs(remaining), values.currency)}</p>
              </div>
            </div>
          </Card>

          {validationError && <p role="alert" className="text-small text-destructive-text">{validationError}</p>}
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save budget'}</Button>
          </div>
        </form>
      )}
    </>
  );
}
