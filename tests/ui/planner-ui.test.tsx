// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React, { forwardRef, useCallback, useLayoutEffect, useRef } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// In Node-hosted jsdom tests, pnpm resolves @lit/react to its "node" SSR stub (which skips
// useLayoutEffect property & event binding). Replicate @lit/react's browser createComponent so
// genuine @devschile/chucao custom elements receive all DOM properties and custom event listeners.
vi.mock('@stencil/react-output-target/runtime', () => ({
  createComponent: <TElement extends HTMLElement>({
    tagName,
    events = {},
    defineCustomElement,
  }: {
    tagName: string;
    elementClass: unknown;
    react: typeof React;
    events?: Record<string, string>;
    defineCustomElement?: () => void;
  }) => {
    defineCustomElement?.();
    const eventKeys = new Set(Object.keys(events));

    const Wrapper = forwardRef<TElement, Record<string, unknown>>((props, forwardedRef) => {
      const elementRef = useRef<TElement | null>(null);
      const listenersRef = useRef<Map<string, EventListener>>(new Map());

      const { children, className, style, ...rest } = props;
      const attrs: Record<string, unknown> = {};
      const customProps: Record<string, unknown> = {};

      for (const [key, value] of Object.entries(rest)) {
        if (
          key.startsWith('data-') ||
          key.startsWith('aria-') ||
          key === 'id' ||
          key === 'slot' ||
          key === 'role'
        ) {
          attrs[key] = value;
        } else {
          customProps[key] = value;
        }
      }

      useLayoutEffect(() => {
        const el = elementRef.current;
        if (!el) {
          return;
        }
        const record = el as unknown as Record<string, unknown>;
        const activeListeners = listenersRef.current;

        for (const [key, value] of Object.entries(customProps)) {
          if (eventKeys.has(key)) {
            const eventName = events[key];
            const prev = activeListeners.get(eventName);
            if (prev) {
              el.removeEventListener(eventName, prev);
              activeListeners.delete(eventName);
            }
            if (typeof value === 'function') {
              const listener = value as EventListener;
              el.addEventListener(eventName, listener);
              activeListeners.set(eventName, listener);
            }
          } else {
            record[key] = value;
          }
        }
      });

      const mergedRef = useCallback(
        (node: TElement | null) => {
          elementRef.current = node;
          if (typeof forwardedRef === 'function') {
            forwardedRef(node);
          } else if (forwardedRef) {
            forwardedRef.current = node;
          }
        },
        [forwardedRef],
      );

      return React.createElement(
        tagName,
        {
          ...attrs,
          className: typeof className === 'string' ? className : undefined,
          style: style as React.CSSProperties | undefined,
          ref: mergedRef,
        },
        children as React.ReactNode,
      );
    });

    Wrapper.displayName = tagName;
    return Wrapper;
  },
}));

import { Footer } from '@/components/Footer';
import { PlannerApp } from '@/components/PlannerApp';
import { encodePlanToHash, getStorageKey, saveStoredProfile } from '@/engine';
import { initAnalytics, trackEvent } from '@/lib/analytics';
import { captureError, initMonitoring } from '@/lib/monitoring';
import { DEFAULT_PLANNER_PROFILE } from '@/types';

interface ChStatPropsElement extends HTMLElement {
  label?: string;
  value?: string;
  hint?: string;
}

interface ChSelectPropsElement extends HTMLElement {
  value?: string;
}

interface ChSwitchPropsElement extends HTMLElement {
  checked?: boolean;
}

beforeAll(() => {
  if (typeof HTMLElement !== 'undefined' && !('attachInternals' in HTMLElement.prototype)) {
    Object.defineProperty(HTMLElement.prototype, 'attachInternals', {
      configurable: true,
      writable: true,
      value: () => ({
        setFormValue: () => undefined,
        setValidity: () => undefined,
      }),
    });
  }
});

function dispatchChEvent<T>(element: Element, eventName: string, detail: T): void {
  act(() => {
    element.dispatchEvent(new CustomEvent(eventName, { detail, bubbles: true, composed: true }));
  });
}

function openCustomization(container: HTMLElement): void {
  const toggle = container.querySelector(
    'button[data-testid="customization-toggle"]',
  ) as HTMLButtonElement | null;
  if (toggle && toggle.getAttribute('aria-expanded') !== 'true') {
    act(() => {
      fireEvent.click(toggle);
    });
  }
}

describe('PlannerApp Spanish (es-CL) UI integration', () => {
  const writeTextMock = vi.fn<(text: string) => Promise<void>>();
  const createObjectUrlMock = vi.fn<(obj: Blob | MediaSource) => string>();
  const revokeObjectUrlMock = vi.fn<(url: string) => void>();
  let capturedBlobs: Blob[] = [];

  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, '', '/2027');
    capturedBlobs = [];

    writeTextMock.mockReset();
    writeTextMock.mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    createObjectUrlMock.mockReset();
    createObjectUrlMock.mockImplementation((obj: Blob | MediaSource) => {
      if (obj instanceof Blob) {
        capturedBlobs.push(obj);
      }
      return 'blob:sanguche-test';
    });
    revokeObjectUrlMock.mockReset();

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectUrlMock,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectUrlMock,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders 2027 Spanish planner, KPIs, Top Sánguches, 12 months, and mandatory legal disclaimer', () => {
    render(
      <>
        <PlannerApp year={2027} />
        <Footer />
      </>,
    );

    expect(screen.getByText('Top Sánguches 2027')).toBeInTheDocument();
    expect(screen.getByText('Calendario interactivo 2027')).toBeInTheDocument();
    expect(screen.getByText('Enero')).toBeInTheDocument();
    expect(screen.getByText('Diciembre')).toBeInTheDocument();

    const ptoUsedStat = screen.getByTestId('kpi-pto-used') as ChStatPropsElement;
    expect(ptoUsedStat.label).toBe('Días pedidos');
    expect(Number(ptoUsedStat.value)).toBeGreaterThan(0);

    expect(screen.queryByTestId('kpi-multiplier')).toBeNull();
    const yearFreeStat = screen.getByTestId('kpi-year-free-days') as ChStatPropsElement;
    expect(yearFreeStat.label).toBe('Días libres en 2027');
    expect(Number(yearFreeStat.value)).toBeGreaterThan(0);

    expect(
      screen.getByText(
        'Basado en la legislación chilena vigente. El Congreso puede aprobar feriados puente adicionales.',
      ),
    ).toBeInTheDocument();
  });

  it('hides the multiplier everywhere by default and reveals it via the settings toggle', async () => {
    const { container } = render(<PlannerApp year={2027} />);

    // The word "multiplicador" and the × format appear in none of the
    // default UI (hero, top bar, cards, settings, mode selector).
    expect(container.textContent).not.toMatch(/multiplicador/iu);
    expect(container.textContent).not.toMatch(/\d+,\d×/u);
    expect(screen.queryByTestId('kpi-multiplier')).toBeNull();
    expect(screen.getByTestId('kpi-year-free-days')).toBeInTheDocument();

    openCustomization(container);
    const modeSelect = screen.getByTestId('select-mode') as ChSelectPropsElement;
    expect(modeSelect.value).toBe('max-multiplier');
    // After opening settings the only mentions are the hidden switch's
    // label and help text inside the accordion; nothing visible changes.
    const accordion = screen.getByTestId('customization-accordion');
    const insideAccordion = (el: Element | null): boolean => el !== null && accordion.contains(el);
    expect(screen.queryAllByText(/multiplicador/iu).filter((el) => !insideAccordion(el))).toEqual(
      [],
    );
    expect(container.textContent).not.toMatch(/\d+,\d×/u);

    const toggle = screen.getByTestId('switch-show-multiplier') as ChSwitchPropsElement;
    expect(insideAccordion(toggle)).toBe(true);
    expect(toggle.checked).toBe(false);

    dispatchChEvent(toggle, 'chChange', true);
    await waitFor(() => {
      expect(screen.getByTestId('kpi-multiplier')).toBeInTheDocument();
    });
    const multiplierStat = screen.getByTestId('kpi-multiplier') as ChStatPropsElement;
    expect(multiplierStat.label).toBe('Multiplicador');
    expect(multiplierStat.value).toMatch(/^\d+,\d×$/u);
    expect(screen.queryByTestId('kpi-year-free-days')).toBeNull();

    // Toggling it back off hides it again.
    dispatchChEvent(toggle, 'chChange', false);
    await waitFor(() => {
      expect(screen.queryByTestId('kpi-multiplier')).toBeNull();
    });
    expect(screen.getByTestId('kpi-year-free-days')).toBeInTheDocument();
  });

  it('switches optimization modes (Solo sánguches puros & Recarga distribuida) and updates KPIs', async () => {
    const { container } = render(<PlannerApp year={2027} />);
    openCustomization(container);

    const modeSelect = screen.getByTestId('select-mode') as ChSelectPropsElement;
    expect(modeSelect.value).toBe('max-multiplier');

    dispatchChEvent(modeSelect, 'chChange', 'pure-sandwiches');
    await waitFor(() => {
      expect(modeSelect.value).toBe('pure-sandwiches');
    });

    const ptoUsedStat = screen.getByTestId('kpi-pto-used') as ChStatPropsElement;
    const pureUsed = Number(ptoUsedStat.value);
    expect(pureUsed).toBeGreaterThan(0);
    expect(pureUsed).toBeLessThanOrEqual(15);

    dispatchChEvent(modeSelect, 'chChange', 'distributed');
    await waitFor(() => {
      expect(modeSelect.value).toBe('distributed');
    });

    const freeDaysStat = screen.getByTestId('kpi-free-days') as ChStatPropsElement;
    expect(Number(freeDaysStat.value)).toBeGreaterThan(0);
  });

  it('activates regional holiday (CL-AP Jun 7) and Feriado Bancario (Dec 31) toggles on calendar', async () => {
    const { container } = render(<PlannerApp year={2027} />);
    openCustomization(container);

    const jun7Button = container.querySelector('button[data-date="2027-06-07"]');
    const dec31Button = container.querySelector('button[data-date="2027-12-31"]');
    expect(jun7Button?.getAttribute('data-category')).not.toBe('holiday-regional');
    expect(dec31Button?.getAttribute('data-category')).not.toBe('holiday-bank');

    const regionSelect = screen.getByTestId('select-region') as ChSelectPropsElement;
    dispatchChEvent(regionSelect, 'chChange', 'CL-AP');

    await waitFor(() => {
      expect(regionSelect.value).toBe('CL-AP');
      expect(
        container.querySelector('button[data-date="2027-06-07"]')?.getAttribute('data-category'),
      ).toBe('holiday-regional');
    });

    const bankSwitch = screen.getByTestId('switch-bank-holiday') as ChSwitchPropsElement;
    dispatchChEvent(bankSwitch, 'chChange', true);

    await waitFor(() => {
      expect(bankSwitch.checked).toBe(true);
      expect(
        container.querySelector('button[data-date="2027-12-31"]')?.getAttribute('data-category'),
      ).toBe('holiday-bank');
    });
  });

  it('applies and removes a Top Sánguche card via 1-click actions', async () => {
    const smallBudget = { ...DEFAULT_PLANNER_PROFILE(2027), legalDays: 5 };
    saveStoredProfile(smallBudget, localStorage);

    const { container } = render(<PlannerApp year={2027} />);

    await waitFor(() => {
      const usedStat = screen.getByTestId('kpi-pto-used') as ChStatPropsElement;
      expect(Number(usedStat.value)).toBeLessThanOrEqual(5);
    });

    const grid = screen.getByTestId('top-sandwiches-grid');
    const cards = Array.from(grid.children);
    const applyCard = cards.find((card) =>
      card.querySelector('ch-button')?.textContent?.includes('Aplicar este sánguche'),
    );
    expect(applyCard).toBeDefined();

    const applyCardTestId = applyCard!.getAttribute('data-testid')!;
    // Extract exact ISO PTO dates from testid: sandwich-card-sandwich-YYYY-MM-DD-YYYY-MM-DD-YYYY-MM-DD_...
    const ptoDateSegment = applyCardTestId.replace(
      /^sandwich-card-sandwich-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2}-/u,
      '',
    );
    const ptoDates = ptoDateSegment.split('_');
    expect(ptoDates.length).toBeGreaterThan(0);

    for (const date of ptoDates) {
      expect(
        container.querySelector(`button[data-date="${date}"]`)?.getAttribute('aria-pressed'),
      ).toBe('false');
    }

    const applyButton = applyCard!.querySelector('ch-button')!;
    dispatchChEvent(applyButton, 'chClick', new MouseEvent('click'));

    await waitFor(() => {
      const card = screen.getByTestId(applyCardTestId);
      expect(card.querySelector('ch-button')?.textContent?.trim()).toBe('Quitar');
      for (const date of ptoDates) {
        expect(
          container.querySelector(`button[data-date="${date}"]`)?.getAttribute('aria-pressed'),
        ).toBe('true');
      }
    });

    const removeButton = screen.getByTestId(applyCardTestId).querySelector('ch-button')!;
    dispatchChEvent(removeButton, 'chClick', new MouseEvent('click'));

    await waitFor(() => {
      for (const date of ptoDates) {
        expect(
          container.querySelector(`button[data-date="${date}"]`)?.getAttribute('aria-pressed'),
        ).toBe('false');
      }
    });
  });

  it('toggles PTO when clicking a working day on the calendar and recalculates KPIs', async () => {
    const { container } = render(<PlannerApp year={2027} />);

    // 2027-02-10 is Wednesday, non-holiday
    const targetDay = container.querySelector<HTMLButtonElement>('button[data-date="2027-02-10"]');
    expect(targetDay).not.toBeNull();
    const initiallyPressed = targetDay!.getAttribute('aria-pressed');

    fireEvent.click(targetDay!);

    await waitFor(() => {
      const updated = container.querySelector<HTMLButtonElement>('button[data-date="2027-02-10"]');
      expect(updated?.getAttribute('aria-pressed')).toBe(
        initiallyPressed === 'true' ? 'false' : 'true',
      );
    });
  });

  it('executes share hash, .ics download, Slack/email request copy, and reset actions', async () => {
    render(<PlannerApp year={2027} />);

    const regionSelect = screen.getByTestId('select-region') as ChSelectPropsElement;
    dispatchChEvent(regionSelect, 'chChange', 'CL-AP');
    await waitFor(() => {
      expect(regionSelect.value).toBe('CL-AP');
    });

    const exportBar = screen.getByTestId('export-bar');
    const buttons = Array.from(exportBar.querySelectorAll('ch-button'));
    const shareBtn = buttons.find((b) => b.textContent?.includes('Compartir enlace'));
    const icsBtn = buttons.find((b) => b.textContent?.includes('Descargar .ics'));
    const copyBtn = buttons.find((b) => b.textContent?.includes('Copiar solicitud'));
    const resetBtn = buttons.find((b) => b.textContent?.includes('Restablecer'));

    expect(shareBtn).toBeDefined();
    expect(icsBtn).toBeDefined();
    expect(copyBtn).toBeDefined();
    expect(resetBtn).toBeDefined();

    // Share link
    dispatchChEvent(shareBtn!, 'chClick', new MouseEvent('click'));
    await waitFor(() => {
      expect(window.location.hash.startsWith('#plan=')).toBe(true);
      expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('#plan='));
    });

    // Download .ics
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    dispatchChEvent(icsBtn!, 'chClick', new MouseEvent('click'));
    expect(createObjectUrlMock).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(capturedBlobs).toHaveLength(1);
    const icsText = await capturedBlobs[0].text();
    expect(icsText).toContain('BEGIN:VCALENDAR');
    expect(icsText).toContain('END:VCALENDAR');

    // Copy PTO request
    dispatchChEvent(copyBtn!, 'chClick', new MouseEvent('click'));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('Total a solicitar:'));
    });

    // Reset
    dispatchChEvent(resetBtn!, 'chClick', new MouseEvent('click'));
    await waitFor(() => {
      expect(window.location.hash).toBe('');
      expect(localStorage.getItem(getStorageKey(2027))).toBeNull();
      expect(regionSelect.value).toBe('CL-RM');
    });
  });

  it('hydrates from URL #plan= hash, asks before replacing a saved plan, and safely ignores corrupt hashes', async () => {
    const hashProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      region: 'CL-NB-CHILLAN' as const,
      legalDays: 20,
      includeBankHoliday: true,
    };
    window.history.replaceState(null, '', `/2027${encodePlanToHash(hashProfile)}`);

    const { container, unmount } = render(<PlannerApp year={2027} />);

    await waitFor(() => {
      const regionSelect = screen.getByTestId('select-region') as ChSelectPropsElement;
      expect(regionSelect.value).toBe('CL-NB-CHILLAN');
      expect(
        container.querySelector('button[data-date="2027-08-20"]')?.getAttribute('data-category'),
      ).toBe('holiday-regional');
      expect(
        container.querySelector('button[data-date="2027-12-31"]')?.getAttribute('data-category'),
      ).toBe('holiday-bank');
    });

    unmount();

    // With a saved plan, the shared link must NOT silently replace it
    localStorage.clear();
    const storedProfile = {
      ...DEFAULT_PLANNER_PROFILE(2027),
      region: 'CL-VS' as const,
      legalDays: 10,
    };
    saveStoredProfile(storedProfile, localStorage);
    window.history.replaceState(null, '', `/2027${encodePlanToHash(hashProfile)}`);

    const second = render(<PlannerApp year={2027} />);
    await waitFor(() => {
      const regionSelect = screen.getByTestId('select-region') as ChSelectPropsElement;
      expect(regionSelect.value).toBe('CL-VS');
    });
    const toastText = screen.getByTestId('toast-region').textContent ?? '';
    expect(toastText).toContain('enlace compartido');
    expect(toastText).toContain('Cargar enlace');
    const loadBtn = Array.from(screen.getByTestId('toast-region').querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Cargar enlace'),
    );
    expect(loadBtn).toBeTruthy();
    fireEvent.click(loadBtn!);
    await waitFor(() => {
      const regionSelect = screen.getByTestId('select-region') as ChSelectPropsElement;
      expect(regionSelect.value).toBe('CL-NB-CHILLAN');
    });
    second.unmount();

    // Corrupt hash should fall back safely without throwing
    localStorage.clear();
    window.history.replaceState(null, '', '/2027#plan=%%%NOT_VALID_BASE64%%%');

    render(<PlannerApp year={2027} />);
    await waitFor(() => {
      const regionSelect = screen.getByTestId('select-region') as ChSelectPropsElement;
      expect(regionSelect.value).toBe('CL-RM');
    });
  });

  it('handles imperative ch-toast self-removal and caps active toasts at 3 without crashing React', async () => {
    render(<PlannerApp year={2027} />);

    const exportBar = screen.getByTestId('export-bar');
    const buttons = Array.from(exportBar.querySelectorAll('ch-button'));
    const icsBtn = buttons.find((b) => b.textContent?.includes('Descargar .ics'))!;
    const resetBtn = buttons.find((b) => b.textContent?.includes('Restablecer'))!;
    const toastRegion = screen.getByTestId('toast-region');

    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    // Emit 4 toasts imperatively and verify max 3 active children are retained
    for (let i = 0; i < 4; i += 1) {
      dispatchChEvent(icsBtn, 'chClick', new MouseEvent('click'));
    }
    expect(toastRegion.querySelectorAll('ch-toast').length).toBe(3);

    // Simulate Chucao <ch-toast> dismiss(): emits chDismiss and removes itself from DOM
    const firstToast = toastRegion.querySelector('ch-toast')!;
    act(() => {
      firstToast.dispatchEvent(new CustomEvent('chDismiss', { bubbles: true, composed: true }));
      firstToast.remove();
    });
    expect(toastRegion.querySelectorAll('ch-toast').length).toBe(2);

    // Subsequent React state update + new toast must not throw NotFoundError: removeChild
    expect(() => {
      dispatchChEvent(resetBtn, 'chClick', new MouseEvent('click'));
    }).not.toThrow();
    expect(toastRegion.querySelectorAll('ch-toast').length).toBe(3);
  });

  it('syncs DaysNumberInput back to default 15 on programmatic reset and offers Deshacer', async () => {
    render(<PlannerApp year={2027} />);

    const legalInput = screen.getByTestId('input-legal-days') as HTMLInputElement;
    expect(legalInput.value).toBe('15');

    fireEvent.change(legalInput, { target: { value: '22' } });
    fireEvent.blur(legalInput);
    await waitFor(() => {
      expect(legalInput.value).toBe('22');
      expect((screen.getByTestId('kpi-pto-used') as ChStatPropsElement).value).toBe('22');
    });

    const exportBar = screen.getByTestId('export-bar');
    const resetBtn = Array.from(exportBar.querySelectorAll('ch-button')).find((b) =>
      b.textContent?.includes('Restablecer'),
    )!;
    dispatchChEvent(resetBtn, 'chClick', new MouseEvent('click'));

    await waitFor(() => {
      expect((screen.getByTestId('input-legal-days') as HTMLInputElement).value).toBe('15');
    });

    // Reset toast carries an Undo action that restores the previous plan
    const undoBtn = Array.from(screen.getByTestId('toast-region').querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Deshacer'),
    );
    expect(undoBtn).toBeTruthy();
    fireEvent.click(undoBtn!);
    await waitFor(() => {
      expect((screen.getByTestId('input-legal-days') as HTMLInputElement).value).toBe('22');
      expect((screen.getByTestId('kpi-pto-used') as ChStatPropsElement).value).toBe('22');
    });
  });

  it('keeps analytics and monitoring as silent no-ops without production secrets', () => {
    expect(() => initAnalytics()).not.toThrow();
    expect(() => trackEvent('plan_reset', { year: 2027 })).not.toThrow();
    expect(() => initMonitoring()).not.toThrow();
    expect(() => captureError(new Error('test error'), { year: 2027 })).not.toThrow();
  });

  it('defaults to light theme, toggles to dark mode, and persists preference in localStorage', async () => {
    render(<PlannerApp year={2027} />);

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });

    const toDarkBtn = screen.getByRole('button', { name: 'Cambiar a tema oscuro' });
    fireEvent.click(toDarkBtn);

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBeNull();
      expect(localStorage.getItem('sanguche:theme')).toBe('dark');
    });

    const toLightBtn = screen.getByRole('button', { name: 'Cambiar a tema claro' });
    fireEvent.click(toLightBtn);

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
      expect(localStorage.getItem('sanguche:theme')).toBe('light');
    });
  });

  it('applies each quick preset from the Office baseline so chained clicks are order-independent', async () => {
    const { container } = render(<PlannerApp year={2027} />);
    openCustomization(container);

    const remoteBtn = screen.getByRole('button', { name: 'Remoto EE.UU.' });
    const shiftBtn = screen.getByRole('button', { name: 'Turnos 7×7' });
    const bankBtn = screen.getByRole('button', { name: 'Bancario' });
    const art70Btn = screen.getByRole('button', { name: 'Art. 70' });
    const officeBtn = screen.getByRole('button', { name: 'Oficina L–V' });

    const only = (active: Element | null): void => {
      for (const chip of [remoteBtn, shiftBtn, bankBtn, art70Btn]) {
        expect(chip.getAttribute('aria-pressed')).toBe(chip === active ? 'true' : 'false');
      }
    };

    expect(officeBtn.getAttribute('aria-pressed')).toBe('true');
    only(null);

    // Remoto then Turnos 7x7 must leave only the shift active
    fireEvent.click(remoteBtn);
    await waitFor(() => only(remoteBtn));
    fireEvent.click(shiftBtn);
    await waitFor(() => only(shiftBtn));

    // Turnos 7x7 then Bancario must leave only bank holiday
    fireEvent.click(bankBtn);
    await waitFor(() => {
      only(bankBtn);
      expect((screen.getByTestId('switch-bank-holiday') as ChSwitchPropsElement).checked).toBe(
        true,
      );
    });

    // Bancario then Art. 70 must leave only Art. 70
    fireEvent.click(art70Btn);
    await waitFor(() => {
      only(art70Btn);
      expect(screen.getByTestId('badge-art70')).toBeInTheDocument();
    });

    // Art. 70 then Turnos 7x7 must leave only the shift active
    fireEvent.click(shiftBtn);
    await waitFor(() => only(shiftBtn));

    // Clicking the active chip again keeps it active (idempotent)
    fireEvent.click(shiftBtn);
    await waitFor(() => only(shiftBtn));

    const freeDaysInYear = (): number =>
      Number((screen.getByTestId('kpi-year-free-days') as ChStatPropsElement).value ?? '0');

    // Baseline: Office after the chip resets
    fireEvent.click(officeBtn);
    await waitFor(() => {
      only(null);
      expect(officeBtn.getAttribute('aria-pressed')).toBe('true');
    });
    const baselineFree = freeDaysInYear();

    // Remoto EE.UU. frees US federal holidays: free days in the year must beat Office
    fireEvent.click(remoteBtn);
    await waitFor(() => {
      only(remoteBtn);
      expect((screen.getByTestId('select-remote-mode') as ChSelectPropsElement).value).toBe(
        'observe-client',
      );
    });
    const remoteFree = freeDaysInYear();
    expect(remoteFree).toBeGreaterThan(baselineFree);

    // Switching the visible remote control to highlight mode turns chip off
    dispatchChEvent(
      screen.getByTestId('select-remote-mode') as ChSelectPropsElement,
      'chChange',
      'highlight-overlaps',
    );
    await waitFor(() => {
      expect((screen.getByTestId('select-remote-mode') as ChSelectPropsElement).value).toBe(
        'highlight-overlaps',
      );
    });
  });

  it('renders featured Mejor jugada spotlight card outside top-sandwiches-grid and toggles it', async () => {
    const smallBudget = { ...DEFAULT_PLANNER_PROFILE(2027), legalDays: 5 };
    saveStoredProfile(smallBudget, localStorage);

    render(<PlannerApp year={2027} />);

    await waitFor(() => {
      expect(screen.getByTestId('featured-sandwich-card')).toBeInTheDocument();
    });

    const featured = screen.getByTestId('featured-sandwich-card');
    expect(screen.getByTestId('top-sandwiches-grid').contains(featured)).toBe(false);

    const actionButton = featured.querySelector('ch-button')!;
    const initialLabel = actionButton.textContent?.trim();
    dispatchChEvent(actionButton, 'chClick', new MouseEvent('click'));

    await waitFor(() => {
      const updatedLabel = screen
        .getByTestId('featured-sandwich-card')
        .querySelector('ch-button')
        ?.textContent?.trim();
      expect(updatedLabel).not.toBe(initialLabel);
    });
  });

  it('filters calendar months by planned breaks and restores all 12 months', async () => {
    render(<PlannerApp year={2027} />);

    expect(screen.getByText('Enero')).toBeInTheDocument();
    const breaksFilter = screen.getByRole('button', { name: /Con descansos \(/u });
    const allFilter = screen.getByRole('button', { name: 'Todos (12)' });

    expect(allFilter.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(breaksFilter);

    await waitFor(() => {
      expect(breaksFilter.getAttribute('aria-pressed')).toBe('true');
    });

    fireEvent.click(allFilter);
    await waitFor(() => {
      expect(allFilter.getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByText('Enero')).toBeInTheDocument();
      expect(screen.getByText('Diciembre')).toBeInTheDocument();
    });
  });

  it('renders readable single-column grids inside ChDrawer, spacious accordion grids, and balanced 2-row hero controls', async () => {
    const { container } = render(<PlannerApp year={2027} />);

    // Advanced device controls are collapsed by default, and the drawer remains mounted.
    const customizationToggle = screen.getByTestId('customization-toggle');
    expect(customizationToggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('customization-simple-controls')).toBeNull();
    expect(screen.queryByTestId('switch-bank-holiday')).toBeNull();
    openCustomization(container);
    expect(customizationToggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('customization-simple-controls')).toBeTruthy();

    // Drawer sections must use strictly single-column grids (no sm:grid-cols-2 / sm:grid-cols-3)
    const drawerVisperas = screen.getByTestId('visperas-grid-drawer');
    const drawerRemote = screen.getByTestId('remote-grid-drawer');
    const drawerLocked = screen.getByTestId('locked-date-grid-drawer');
    const drawerBlackout = screen.getByTestId('blackout-grid-drawer');

    for (const grid of [drawerVisperas, drawerRemote, drawerLocked]) {
      expect(grid.className).toContain('grid-cols-1');
      expect(grid.className).not.toContain('sm:grid-cols-2');
      expect(grid.className).not.toContain('sm:grid-cols-3');
      expect(grid.className).not.toContain('md:grid-cols-2');
      expect(grid.className).not.toContain('lg:grid-cols-3');
    }
    expect(drawerBlackout.className).toContain('grid-cols-3');
    expect(drawerBlackout.className).not.toContain('sm:grid-cols-6');

    // Accordion uses spacious lg:grid-cols-3 and switches remote grid to md:grid-cols-2 only when US pack is active
    const accordionVisperas = screen.getByTestId('visperas-grid-accordion');
    const accordionLocked = screen.getByTestId('locked-date-grid-accordion');
    const accordionRemote = screen.getByTestId('remote-grid-accordion');
    expect(accordionVisperas.className).toContain('lg:grid-cols-3');
    expect(accordionLocked.className).toContain('lg:grid-cols-3');
    expect(accordionRemote.className).toContain('grid-cols-1');
    expect(accordionRemote.className).not.toContain('md:grid-cols-2');

    // Turnos 7×7 exposes the shift inputs; the global remote grid stays single-column
    // until the US pack is selected through its own control.
    fireEvent.click(screen.getByRole('button', { name: 'Turnos 7×7' }));

    await waitFor(() => {
      expect(screen.getByTestId('shift-inputs-grid-drawer').className).toBe(
        'grid grid-cols-1 gap-3',
      );
      expect(screen.getByTestId('shift-inputs-grid-accordion').className).toContain(
        'md:grid-cols-3',
      );
    });

    // Hero quick controls use balanced 2-row flex container
    const heroControls = screen.getByTestId('hero-quick-controls');
    expect(heroControls.children).toHaveLength(2);
    expect(heroControls.children[0].className).toContain('sm:grid-cols-2');
    expect(heroControls.children[1].className).toContain('sm:grid-cols-[minmax(0,1fr)_auto]');
  });

  it('activates Vacaciones maxxing via hero chip, supports fewer days, sweet spots, alternate period selection, and exports', async () => {
    const { container } = render(<PlannerApp year={2027} />);
    openCustomization(container);

    const maxxingChip = screen.getByTestId('chip-vacaciones-maxxing');
    expect(maxxingChip.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('vacaciones-maxxing-panel')).toBeNull();

    fireEvent.click(maxxingChip);

    await waitFor(() => {
      expect(maxxingChip.getAttribute('aria-pressed')).toBe('true');
      expect((screen.getByTestId('select-mode') as ChSelectPropsElement).value).toBe(
        'vacaciones-maxxing',
      );
      expect(screen.getByTestId('vacaciones-maxxing-panel')).toBeInTheDocument();
      expect(screen.getByTestId('maxxing-featured-card')).toHaveTextContent('25 días seguidos');
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        'Convierte 15 días en 25 días libres seguidos en 2027',
      );
    });

    // Click a Pareto sweet-spot chip (13d -> 23 seguidos)
    const sweetSpot13 = screen.getByTestId('maxxing-sweet-spot-13');
    fireEvent.click(sweetSpot13);

    await waitFor(() => {
      expect((screen.getByTestId('kpi-pto-used') as ChStatPropsElement).value).toBe('13');
      expect((screen.getByTestId('kpi-pto-remaining') as ChStatPropsElement).value).toBe('2');
      expect(screen.getByTestId('input-maxxing-days')).toBeInTheDocument();
      expect((screen.getByTestId('input-maxxing-days') as HTMLInputElement).value).toBe('13');
      expect(screen.getByText(/Te guardas 2 días en tu saldo/u)).toBeInTheDocument();
    });

    // Adjust custom fewer days input to 8
    const maxxingInput = screen.getByTestId('input-maxxing-days') as HTMLInputElement;
    fireEvent.change(maxxingInput, { target: { value: '8' } });
    fireEvent.blur(maxxingInput);

    await waitFor(() => {
      expect(maxxingInput.value).toBe('8');
      expect((screen.getByTestId('kpi-pto-used') as ChStatPropsElement).value).toBe('8');
      expect((screen.getByTestId('kpi-pto-remaining') as ChStatPropsElement).value).toBe('7');
      expect(screen.getByText(/Te guardas 7 días en tu saldo/u)).toBeInTheDocument();
    });

    // Switch back to full budget via segmented control
    const scopeControl = screen.getByTestId('maxxing-scope-control');
    dispatchChEvent(scopeControl, 'chChange', 'all');

    await waitFor(() => {
      expect((screen.getByTestId('kpi-pto-used') as ChStatPropsElement).value).toBe('15');
      expect(screen.queryByTestId('input-maxxing-days')).toBeNull();
    });

    // Pick an alternative period from the options grid
    const optionsGrid = screen.getByTestId('maxxing-options-grid');
    const altChooseBtn = Array.from(optionsGrid.querySelectorAll('ch-button')).find((b) =>
      b.textContent?.includes('Elegir estas fechas'),
    )!;
    expect(altChooseBtn).toBeDefined();
    dispatchChEvent(altChooseBtn, 'chClick', new MouseEvent('click'));

    await waitFor(() => {
      expect(screen.getByTestId('maxxing-featured-card')).toHaveTextContent('Ventana elegida');
    });

    // .ics export and request copy work in vacaciones-maxxing mode
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const exportBar = screen.getByTestId('export-bar');
    const buttons = Array.from(exportBar.querySelectorAll('ch-button'));
    const icsBtn = buttons.find((b) => b.textContent?.includes('Descargar .ics'))!;
    const copyBtn = buttons.find((b) => b.textContent?.includes('Copiar solicitud'))!;

    dispatchChEvent(icsBtn, 'chClick', new MouseEvent('click'));
    expect(capturedBlobs).toHaveLength(1);
    const icsText = await capturedBlobs[0].text();
    expect(icsText).toContain('BEGIN:VEVENT');

    dispatchChEvent(copyBtn, 'chClick', new MouseEvent('click'));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('25 días corridos'));
    });

    // Toggling the Hero chip again exits vacaciones-maxxing cleanly
    fireEvent.click(maxxingChip);
    await waitFor(() => {
      expect(maxxingChip.getAttribute('aria-pressed')).toBe('false');
      expect(screen.queryByTestId('vacaciones-maxxing-panel')).toBeNull();
    });
  });

  it('filters Vacaciones maxxing windows to chosen months and clears the filter', async () => {
    render(<PlannerApp year={2027} />);

    fireEvent.click(screen.getByTestId('chip-vacaciones-maxxing'));
    await waitFor(() => {
      expect(screen.getByTestId('maxxing-featured-card')).toHaveTextContent('25 días seguidos');
    });

    // Month chips exist and start with no filter selected
    const monthsGrid = screen.getByTestId('maxxing-months-grid');
    expect(monthsGrid).toBeInTheDocument();
    expect(screen.getByTestId('maxxing-month-1').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('maxxing-month-9').getAttribute('aria-pressed')).toBe('false');

    // Choosing January only forces a January streak
    fireEvent.click(screen.getByTestId('maxxing-month-1'));
    await waitFor(() => {
      expect(screen.getByTestId('maxxing-month-1').getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByTestId('maxxing-featured-card')).toHaveTextContent('24 días seguidos');
      expect(screen.getByTestId('maxxing-featured-card')).toHaveTextContent('ene');
      expect(screen.getByTestId('maxxing-months-clear')).toBeInTheDocument();
    });
    // Adding a second month keeps a valid filtered result
    fireEvent.click(screen.getByTestId('maxxing-month-2'));
    await waitFor(() => {
      expect(screen.getByTestId('maxxing-month-2').getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByTestId('maxxing-featured-card')).toBeInTheDocument();
    });

    // Clearing the filter restores the unrestricted September streak
    fireEvent.click(screen.getByTestId('maxxing-months-clear'));
    await waitFor(() => {
      expect(screen.getByTestId('maxxing-featured-card')).toHaveTextContent('25 días seguidos');
      expect(screen.getByTestId('maxxing-month-1').getAttribute('aria-pressed')).toBe('false');
      expect(screen.queryByTestId('maxxing-months-clear')).toBeNull();
    });
  });

  it('shows the empty maxxing state when the chosen months produce no window', async () => {
    render(<PlannerApp year={2027} />);

    fireEvent.click(screen.getByTestId('chip-vacaciones-maxxing'));
    await waitFor(() => {
      expect(screen.getByTestId('vacaciones-maxxing-panel')).toBeInTheDocument();
    });

    // Allowing only February while February is also blacked out months leaves no window
    fireEvent.click(screen.getByTestId('maxxing-month-2'));
    await waitFor(() => {
      expect(screen.getByTestId('maxxing-month-2').getAttribute('aria-pressed')).toBe('true');
    });

    // Black out February from the always-mounted advanced drawer, then the filter cannot satisfy a window
    const febBtn = Array.from(
      screen.getByTestId('blackout-grid-drawer').querySelectorAll('button'),
    ).find((b) => b.textContent?.trim().toLowerCase() === 'feb')!;
    fireEvent.click(febBtn);

    await waitFor(() => {
      expect(screen.queryByTestId('maxxing-featured-card')).toBeNull();
      expect(screen.getByTestId('vacaciones-maxxing-panel')).toBeInTheDocument();
    });
    // Notices start collapsed: the warning text only shows after expanding the bar.
    const warningsToggle = screen.getByTestId('plan-warnings-toggle');
    expect(warningsToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(warningsToggle);
    await waitFor(() => {
      expect(screen.getByTestId('plan-warnings')).toHaveTextContent(
        'Ninguna racha cabe en los meses permitidos',
      );
    });
  });

  it('clamps and explains out-of-range days inputs instead of silently accepting them', async () => {
    const { container } = render(<PlannerApp year={2027} />);
    openCustomization(container);

    const legalInput = screen.getByTestId('input-legal-days') as HTMLInputElement;
    const adminInput = screen.getByTestId('input-admin-days') as HTMLInputElement;

    // Keydown rejects '-', '+', 'e', 'E', '.', ',', letters, symbols, spaces
    for (const badKey of ['-', '+', 'e', 'E', '.', ',', 'a', ' ', '$']) {
      expect(fireEvent.keyDown(legalInput, { key: badKey })).toBe(false);
      expect(fireEvent.keyDown(adminInput, { key: badKey })).toBe(false);
    }

    // Non-numeric or out-of-range text stays as a draft while focused, then the
    // commit writes back the clamped value and explains the limit.
    for (const badValue of ['-5', 'abc', '12.5']) {
      fireEvent.change(legalInput, { target: { value: badValue } });
      expect(legalInput.value).toBe(badValue);
      fireEvent.blur(legalInput);
      expect(legalInput.value).toBe('15');
      expect(screen.getByTestId('input-legal-days-message')).toBeInTheDocument();
    }

    // Invalid paste is ignored; valid paste with whitespace is accepted
    for (const badPaste of ['-10', '+5', '12.5', '1e3', 'abc', '0']) {
      legalInput.setSelectionRange(0, legalInput.value.length);
      fireEvent.paste(legalInput, {
        clipboardData: { getData: () => badPaste },
      });
    }
    expect(fireEvent.drop(legalInput)).toBe(false);
    legalInput.setSelectionRange(0, legalInput.value.length);
    fireEvent.paste(legalInput, {
      clipboardData: { getData: () => ' 25 ' },
    });
    fireEvent.blur(legalInput);
    await waitFor(() => {
      expect(legalInput.value).toBe('25');
      expect((screen.getByTestId('kpi-pto-used') as ChStatPropsElement).value).toBe('25');
    });

    // 365 or 1000 clamps to 40 with an explicit message
    fireEvent.change(legalInput, { target: { value: '365' } });
    fireEvent.blur(legalInput);
    await waitFor(() => {
      expect(legalInput.value).toBe('40');
      expect(screen.getByTestId('input-legal-days-message')).toHaveTextContent('Máximo 40');
      expect((screen.getByTestId('kpi-pto-used') as ChStatPropsElement).value).toBe('40');
    });
    fireEvent.change(legalInput, { target: { value: '1000' } });
    fireEvent.blur(legalInput);
    expect(legalInput.value).toBe('40');

    // Seconds-style decimals are rejected on commit (non-integer text)
    fireEvent.change(legalInput, { target: { value: '7.5' } });
    expect(legalInput.value).toBe('7.5');
    fireEvent.blur(legalInput);
    expect(legalInput.value).toBe('40');
    expect(screen.getByTestId('input-legal-days-message')).toHaveTextContent('número entero');

    // Empty field restores the last valid value and explains the range
    fireEvent.change(legalInput, { target: { value: '' } });
    expect(legalInput.value).toBe('');
    fireEvent.blur(legalInput);
    expect(legalInput.value).toBe('40');
    expect(screen.getByTestId('input-legal-days-message')).toBeInTheDocument();

    // ArrowDown clamps at min=1; below-min commit clamps to 1 with a message
    fireEvent.change(legalInput, { target: { value: '1' } });
    fireEvent.blur(legalInput);
    await waitFor(() => {
      expect(legalInput.value).toBe('1');
    });
    fireEvent.keyDown(legalInput, { key: 'ArrowDown' });
    expect(legalInput.value).toBe('1');
    fireEvent.keyDown(legalInput, { key: 'ArrowUp' });
    await waitFor(() => {
      expect(legalInput.value).toBe('2');
    });

    // Admin days allows 0..10; 99 clamps to 10 with a message
    expect(adminInput.value).toBe('0');
    fireEvent.keyDown(adminInput, { key: 'ArrowDown' });
    expect(adminInput.value).toBe('0');
    fireEvent.change(adminInput, { target: { value: '5' } });
    fireEvent.blur(adminInput);
    await waitFor(() => {
      expect(adminInput.value).toBe('5');
    });
    fireEvent.change(adminInput, { target: { value: '99' } });
    fireEvent.blur(adminInput);
    await waitFor(() => {
      expect(adminInput.value).toBe('10');
      expect(screen.getByTestId('input-admin-days-message')).toHaveTextContent('Máximo 10');
    });

    // Vacaciones maxxing fewer-days input also clamps and explains
    fireEvent.change(legalInput, { target: { value: '15' } });
    fireEvent.blur(legalInput);
    fireEvent.click(screen.getByTestId('chip-vacaciones-maxxing'));
    await waitFor(() => {
      expect(screen.getByTestId('maxxing-scope-control')).toBeInTheDocument();
    });
    dispatchChEvent(screen.getByTestId('maxxing-scope-control'), 'chChange', 'custom');
    await waitFor(() => {
      expect(screen.getByTestId('input-maxxing-days')).toBeInTheDocument();
    });
    const maxxingInput = screen.getByTestId('input-maxxing-days') as HTMLInputElement;
    fireEvent.change(maxxingInput, { target: { value: '0' } });
    fireEvent.blur(maxxingInput);
    expect(Number(maxxingInput.value)).toBeGreaterThanOrEqual(1);

    // Shift inputs clamp to 1..60 with a message when out of range
    fireEvent.click(screen.getByRole('button', { name: 'Turnos 7×7' }));
    await waitFor(() => {
      expect(screen.getByTestId('input-shift-on-drawer')).toBeInTheDocument();
    });
    const shiftOnInput = screen.getByTestId('input-shift-on-drawer') as HTMLInputElement;
    expect(shiftOnInput.value).toBe('7');
    fireEvent.change(shiftOnInput, { target: { value: '99' } });
    fireEvent.blur(shiftOnInput);
    await waitFor(() => {
      expect(shiftOnInput.value).toBe('60');
      expect(screen.getByTestId('input-shift-on-drawer-message')).toBeInTheDocument();
    });
  });

  it('shows the fixed-date validation error for empty and out-of-year dates and lists added dates', async () => {
    const { container } = render(<PlannerApp year={2028} />);

    // Switch the URL to 2028 semantics: this render uses year=2028 directly.
    const lockedList = () => container.querySelector('ul[aria-label="Fechas fijas agregadas"]');
    expect(lockedList()).toBeNull();

    const drawer = container.querySelector('[data-testid="locked-date-grid-drawer"]')!;
    const dateInput = drawer.querySelector('ch-input') as HTMLElement;
    expect(dateInput).toBeTruthy();
    const motivoInput = drawer.querySelectorAll('ch-input')[1] as HTMLElement;
    const addBtn = drawer.parentElement!.querySelector('ch-button') as HTMLElement;
    expect(addBtn).toBeTruthy();

    const alertText = (): string => {
      const alerts = screen.queryAllByRole('alert');
      return alerts.map((a) => a.textContent ?? '').join(' ');
    };

    // Empty date is rejected with an error, not turned into July 15
    dispatchChEvent(dateInput, 'chChange', '');
    dispatchChEvent(motivoInput, 'chChange', 'Cumpleaños');
    dispatchChEvent(addBtn, 'chClick', new MouseEvent('click'));
    await waitFor(() => {
      expect(alertText()).toContain('Elige una fecha');
    });
    expect(lockedList()).toBeNull();

    // Out-of-year date is rejected
    dispatchChEvent(dateInput, 'chChange', '2027-12-31');
    dispatchChEvent(motivoInput, 'chChange', 'Cumpleaños');
    dispatchChEvent(addBtn, 'chClick', new MouseEvent('click'));
    await waitFor(() => {
      expect(alertText()).toContain('dentro de 2028');
    });
    expect(lockedList()).toBeNull();

    // Valid 2028 date is added and appears in the list with a Quitar button
    dispatchChEvent(dateInput, 'chChange', '2028-03-15');
    dispatchChEvent(motivoInput, 'chChange', 'Cumpleaños');
    dispatchChEvent(addBtn, 'chClick', new MouseEvent('click'));
    await waitFor(() => {
      expect(lockedList()).not.toBeNull();
      expect(lockedList()!.textContent).toContain('2028-03-15');
      expect(lockedList()!.textContent).toContain('Cumpleaños');
    });

    const removeBtn = lockedList()!.querySelector('ch-button') as HTMLElement;
    dispatchChEvent(removeBtn, 'chClick', new MouseEvent('click'));
    await waitFor(() => {
      expect(lockedList()).toBeNull();
    });
  });

  it('warns when the .ics would be empty', async () => {
    const { container } = render(<PlannerApp year={2027} />);
    openCustomization(container);

    const exportBar = screen.getByTestId('export-bar');
    const icsBtn = Array.from(exportBar.querySelectorAll('ch-button')).find((b) =>
      b.textContent?.includes('Descargar .ics'),
    )!;

    // Black out every month so no break is planned, then download
    const modeSelect = screen.getByTestId('select-mode') as ChSelectPropsElement;
    dispatchChEvent(modeSelect, 'chChange', 'pure-sandwiches');
    const blackoutButtons = Array.from(
      screen.getByTestId('blackout-grid-drawer').querySelectorAll('button'),
    );
    for (const btn of blackoutButtons) {
      fireEvent.click(btn);
    }
    await waitFor(() => {
      expect(screen.getByTestId('toast-region').textContent).not.toContain('descargado');
    });
    dispatchChEvent(icsBtn, 'chClick', new MouseEvent('click'));
    await waitFor(() => {
      expect(screen.getByTestId('toast-region').textContent).toContain('vacío');
    });
  });

  it('renders calm collapsible PlanNotices instead of ChAlert and toggles detail visibility', async () => {
    const { container } = render(<PlannerApp year={2027} />);
    openCustomization(container);

    const modeSelect = screen.getByTestId('select-mode') as ChSelectPropsElement;
    dispatchChEvent(modeSelect, 'chChange', 'pure-sandwiches');

    await waitFor(() => {
      expect(screen.getByTestId('plan-warnings')).toBeInTheDocument();
    });

    const warningsBox = screen.getByTestId('plan-warnings');
    expect(warningsBox.querySelector('ch-alert')).toBeNull();

    const toggleBtn = screen.getByTestId('plan-warnings-toggle');
    // Collapsed by default: the bar is visible, the warning list is not.
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(toggleBtn.textContent).toContain('Ver detalle');
    expect(warningsBox.textContent).not.toContain('hasta 1 día hábil pedido');
    expect(warningsBox.querySelector('ul')).toBeNull();
    expect(document.getElementById(toggleBtn.getAttribute('aria-controls') ?? '')).toBeNull();

    fireEvent.click(toggleBtn);
    await waitFor(() => {
      expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
      expect(warningsBox.textContent).toContain('hasta 1 día hábil pedido');
      expect(toggleBtn.textContent).toContain('Ocultar');
      const list = document.getElementById(toggleBtn.getAttribute('aria-controls') ?? '');
      expect(list).toBeTruthy();
      expect(list?.tagName).toBe('UL');
    });

    fireEvent.click(toggleBtn);
    await waitFor(() => {
      expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
      expect(warningsBox.textContent).not.toContain('hasta 1 día hábil pedido');
      expect(toggleBtn.textContent).toContain('Ver detalle');
    });
  });

  it('keeps ChAccordion open on bubbled child chChange, closes on own undefined, and scopes locked errors', async () => {
    const { container } = render(<PlannerApp year={2027} />);
    openCustomization(container);
    const accordion = container.querySelector('ch-accordion') as HTMLElement & { value?: string };
    expect(accordion).toBeTruthy();

    // Open rules-locked directly on ChAccordion
    dispatchChEvent(accordion, 'chChange', 'rules-locked');
    await waitFor(() => {
      expect(accordion.value).toBe('rules-locked');
    });

    // Child chChange bubbling up must NOT collapse or switch the accordion
    const accordionLockedGrid = container.querySelector(
      '[data-testid="locked-date-grid-accordion"]',
    )!;
    const motivoInput = accordionLockedGrid.querySelectorAll('ch-input')[1] as HTMLElement;
    dispatchChEvent(motivoInput, 'chChange', 'Cumpleaños');
    await waitFor(() => {
      expect(accordion.value).toBe('rules-locked');
    });

    // Trigger validation error in drawer only: must render exactly one role="alert"
    const drawerLockedGrid = container.querySelector('[data-testid="locked-date-grid-drawer"]')!;
    const addBtn = drawerLockedGrid.parentElement!.querySelector('ch-button') as HTMLElement;
    dispatchChEvent(addBtn, 'chClick', new MouseEvent('click'));
    await waitFor(() => {
      expect(screen.getAllByRole('alert')).toHaveLength(1);
    });

    // Closing the accordion itself emits undefined and collapses it cleanly
    dispatchChEvent(accordion, 'chChange', undefined);
    await waitFor(() => {
      expect(accordion.value).toBeUndefined();
    });
  });

  it('persists Undo after Reset and protects saved plans during hashchange events', async () => {
    render(<PlannerApp year={2027} />);
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });

    const legalInput = screen.getByTestId('input-legal-days') as HTMLInputElement;
    // Live KPI update on valid in-range typing (before blur)
    fireEvent.change(legalInput, { target: { value: '22' } });
    await waitFor(() => {
      expect((screen.getByTestId('kpi-pto-used') as ChStatPropsElement).value).toBe('22');
      expect(localStorage.getItem(getStorageKey(2027))).toContain('"legalDays":22');
    });

    const exportBar = screen.getByTestId('export-bar');
    const resetBtn = Array.from(exportBar.querySelectorAll('ch-button')).find((b) =>
      b.textContent?.includes('Restablecer'),
    )!;
    dispatchChEvent(resetBtn, 'chClick', new MouseEvent('click'));

    await waitFor(() => {
      expect(localStorage.getItem(getStorageKey(2027))).toBeNull();
    });

    const undoBtn = Array.from(screen.getByTestId('toast-region').querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Deshacer'),
    )!;
    fireEvent.click(undoBtn);
    await waitFor(() => {
      expect(localStorage.getItem(getStorageKey(2027))).toContain('"legalDays":22');
    });

    // hashchange with a different valid plan must prompt before overwriting
    const otherHash = encodePlanToHash({ ...DEFAULT_PLANNER_PROFILE(2027), legalDays: 9 });
    act(() => {
      window.history.replaceState(null, '', `/2027${otherHash}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await waitFor(() => {
      expect((screen.getByTestId('input-legal-days') as HTMLInputElement).value).toBe('22');
      expect(screen.getByTestId('toast-region').textContent).toContain('Cargar enlace');
    });

    // hashchange with corrupt hash warns instead of failing silently
    act(() => {
      window.history.replaceState(null, '', '/2027#plan=%%%BAD%%%');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('toast-region').textContent).toContain('no es válido');
    });
  });

  it('shows US remote holidays in calendar filter/lists and lifts calendar filter on jump', async () => {
    render(<PlannerApp year={2027} />);

    fireEvent.click(screen.getByRole('button', { name: 'Remoto EE.UU.' }));
    await waitFor(() => {
      const holidaysBtn = screen.getByRole('button', { name: /Con feriados \(/u });
      expect(holidaysBtn.textContent).not.toContain('(0)');
      expect(screen.getByText(/Thanksgiving Day \(Remoto\)/u)).toBeInTheDocument();
    });

    // Switching to highlight-overlaps keeps Remoto EE.UU. chip active
    dispatchChEvent(
      screen.getByTestId('select-remote-mode') as ChSelectPropsElement,
      'chChange',
      'highlight-overlaps',
    );
    await waitFor(() => {
      const remoteChip = screen.getByRole('button', { name: 'Remoto EE.UU.' });
      expect(remoteChip.getAttribute('aria-pressed')).toBe('true');
    });

    // Apply Vacaciones maxxing and verify duplicate featured card is hidden
    fireEvent.click(screen.getByTestId('chip-vacaciones-maxxing'));
    await waitFor(() => {
      expect(screen.getByTestId('maxxing-featured-card')).toBeInTheDocument();
      expect(screen.queryByTestId('featured-sandwich-card')).toBeNull();
    });

    // Filter calendar to holidays-only, then click Ver en calendario to auto-lift filter
    fireEvent.click(screen.getByRole('button', { name: /Con feriados \(/u }));
    const jumpBtn = Array.from(
      screen.getByTestId('maxxing-featured-card').querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Ver en calendario'))!;
    fireEvent.click(jumpBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Todos (12)' }).getAttribute('aria-pressed')).toBe(
        'true',
      );
    });
  });

  it('clears stale DaysNumberInput errors on external updates and links aria-describedby to alert', async () => {
    render(<PlannerApp year={2027} />);

    const legalInput = screen.getByTestId('input-legal-days') as HTMLInputElement;
    fireEvent.change(legalInput, { target: { value: '99' } });
    fireEvent.blur(legalInput);

    await waitFor(() => {
      const msg = screen.getByTestId('input-legal-days-message');
      expect(msg.getAttribute('role')).toBe('alert');
      expect(legalInput.getAttribute('aria-describedby')).toContain(msg.id);
      expect(legalInput.getAttribute('aria-invalid')).toBe('true');
    });

    // Reset externally changes value from 40 -> 15 and must clear stale alert
    const exportBar = screen.getByTestId('export-bar');
    const resetBtn = Array.from(exportBar.querySelectorAll('ch-button')).find((b) =>
      b.textContent?.includes('Restablecer'),
    )!;
    dispatchChEvent(resetBtn, 'chClick', new MouseEvent('click'));

    await waitFor(() => {
      expect(legalInput.value).toBe('15');
      expect(screen.queryByTestId('input-legal-days-message')).toBeNull();
      expect(legalInput.getAttribute('aria-invalid')).toBeNull();
      expect(legalInput.getAttribute('aria-describedby')).not.toContain('-message');
    });
  });

  it('clears conflicting manual off overrides when adding a personal fixed date and validates shift anchor dates', async () => {
    saveStoredProfile(
      { ...DEFAULT_PLANNER_PROFILE(2027), manualOverrides: { '2027-03-10': 'off' } },
      localStorage,
    );
    const { container } = render(<PlannerApp year={2027} />);
    await waitFor(() => {
      expect(container.querySelector('button[data-date="2027-03-10"]')).toBeTruthy();
    });

    const drawerGrid = container.querySelector('[data-testid="locked-date-grid-drawer"]')!;
    const dateInput = drawerGrid.querySelector('ch-input') as HTMLElement;
    const motivoInput = drawerGrid.querySelectorAll('ch-input')[1] as HTMLElement;
    const kindSelect = drawerGrid.querySelector('ch-select') as HTMLElement;
    const addBtn = drawerGrid.parentElement!.querySelector('ch-button') as HTMLElement;

    dispatchChEvent(dateInput, 'chChange', '2027-03-10');
    dispatchChEvent(motivoInput, 'chChange', 'Trámite');
    dispatchChEvent(kindSelect, 'chChange', 'personal-pto');
    dispatchChEvent(addBtn, 'chClick', new MouseEvent('click'));

    await waitFor(() => {
      const march10 = container.querySelector('button[data-date="2027-03-10"]');
      expect(march10?.getAttribute('data-category')).toBe('pto-legal');
    });

    // Shift anchor date inline validation
    fireEvent.click(screen.getByRole('button', { name: 'Turnos 7×7' }));
    await waitFor(() => {
      expect(container.querySelector('[data-testid="shift-inputs-grid-drawer"]')).toBeTruthy();
    });
    const shiftGrid = container.querySelector('[data-testid="shift-inputs-grid-drawer"]')!;
    const anchorInput = shiftGrid.querySelector('ch-input') as HTMLElement;
    dispatchChEvent(anchorInput, 'chChange', 'not-a-date');
    await waitFor(() => {
      expect(screen.getByTestId('shift-anchor-error-drawer')).toHaveTextContent('AAAA-MM-DD');
    });
  });

  it('offers Quitar filtro de meses CTA in the empty Vacaciones maxxing state', async () => {
    render(<PlannerApp year={2027} />);

    fireEvent.click(screen.getByTestId('chip-vacaciones-maxxing'));
    await waitFor(() => {
      expect(screen.getByTestId('vacaciones-maxxing-panel')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('maxxing-month-2'));
    const febBlackout = Array.from(
      screen.getByTestId('blackout-grid-drawer').querySelectorAll('button'),
    ).find((b) => b.getAttribute('aria-label') === 'Febrero')!;
    fireEvent.click(febBlackout);

    await waitFor(() => {
      expect(screen.getByTestId('maxxing-empty-clear-months')).toBeInTheDocument();
    });

    dispatchChEvent(
      screen.getByTestId('maxxing-empty-clear-months'),
      'chClick',
      new MouseEvent('click'),
    );
    await waitFor(() => {
      expect(screen.getByTestId('maxxing-featured-card')).toBeInTheDocument();
    });
  });
});
