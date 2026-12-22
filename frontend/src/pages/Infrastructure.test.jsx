/**
 * src/pages/Infrastructure.test.jsx — the register page wired to mocked service
 * modules, which is how the API contract, the loading / empty / error states and
 * the role rules get checked together. No backend is started: the service
 * modules stand in for it and return the shapes documented in
 * services/service.service.js, so a page that drifts from those shapes fails.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const auth = vi.hoisted(() => ({ canWrite: true, canDelete: true, isAuthenticated: true, role: 'engineer' }));

vi.mock('../hooks/useAuth.jsx', () => ({ useAuth: () => auth }));
vi.mock('../services/service.service.js', () => ({
  listServices: vi.fn(), getService: vi.fn(), createService: vi.fn(),
  updateService: vi.fn(), deleteService: vi.fn(),
}));
vi.mock('../services/dependency.service.js', () => ({
  listDependencies: vi.fn(), fetchGraph: vi.fn(), createDependency: vi.fn(), deleteDependency: vi.fn(),
}));

import Infrastructure from './Infrastructure.jsx';
import * as serviceService from '../services/service.service.js';
import * as dependencyService from '../services/dependency.service.js';

const PAYMENTS = { _id: 's1', name: 'payments-api', type: 'backend', status: 'healthy', rto: 120, rpo: 15, description: 'Card authorisation flow' };
const LEDGER = { _id: 's2', name: 'ledger-db', type: 'database', status: 'warning', rto: 1440, rpo: 720, description: '' };
const MAIL = { _id: 's3', name: 'mail-worker', type: 'worker', status: 'failed', rto: 0, rpo: 0, description: '' };
const EDGE = { _id: 'e1', sourceServiceId: { _id: 's1', name: 'payments-api' }, dependsOnServiceId: { _id: 's2', name: 'ledger-db' } };

const apiErr = (message, status, fieldErrors = {}) => Object.assign(new Error(message), { status, fieldErrors });
const renderPage = () => render(<MemoryRouter><Infrastructure /></MemoryRouter>);
const ready = () => screen.findByText(/returned by the API/);

describe('Infrastructure page', () => {
  beforeEach(() => {
    Object.assign(auth, { canWrite: true, canDelete: true, isAuthenticated: true, role: 'engineer' });
    serviceService.listServices.mockImplementation((params = {}) => Promise.resolve(
      params.search === 'ghost' ? { count: 0, services: [] } : { count: 3, services: [PAYMENTS, LEDGER, MAIL] },
    ));
    dependencyService.listDependencies.mockResolvedValue({ count: 0, dependencies: [] });
    dependencyService.fetchGraph.mockResolvedValue({ nodes: [], edges: [] });
    serviceService.getService.mockResolvedValue({
      service: PAYMENTS,
      dependsOn: [{ _id: 's2', name: 'ledger-db' }],
      dependents: [],
    });
  });

  afterEach(() => { vi.resetAllMocks(); });

  it('keeps the table shape while the register loads, then fills it in', async () => {
    let release;
    serviceService.listServices.mockImplementation(() => new Promise((res) => { release = res; }));
    const { container } = renderPage();
    expect(await screen.findByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('payments-api')).not.toBeInTheDocument();
    expect(container.querySelectorAll('.skeleton').length).toBeGreaterThan(0);

    await waitFor(() => { release({ count: 1, services: [PAYMENTS] }); });
    expect(await ready()).toHaveTextContent('1 service returned by the API');
    expect(container.querySelectorAll('.skeleton')).toHaveLength(0);
  });

  it('renders the register with targets read as time, not raw minutes', async () => {
    renderPage();
    expect(await ready()).toHaveTextContent('3 services returned by the API');
    expect(screen.getByText('2 h')).toBeInTheDocument();      // payments rto 120
    expect(screen.getByText('1 d')).toBeInTheDocument();      // ledger rto 1440
    expect(screen.getAllByText('0 min')).toHaveLength(2);     // mail targets are 0, not a dash
    // "healthy" is also a filter option, so look for the tone-styled pill
    const pill = screen.getAllByText('healthy').find((el) => el.className.includes('text-ok'));
    expect(pill).toBeTruthy();
    expect(screen.getByText(/Card authorisation flow/)).toBeInTheDocument();
    expect(screen.getAllByText('Isolated')).toHaveLength(3);  // no links recorded at all
  });

  it('sends the filters to the API instead of slicing the list in the browser', async () => {
    renderPage();
    await ready();
    fireEvent.change(screen.getByLabelText('Search services'), { target: { value: 'ghost' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Apply' }).closest('form'));
    await waitFor(() => expect(serviceService.listServices)
      .toHaveBeenLastCalledWith({ search: 'ghost' }));
    expect(await screen.findByText('No service matches those filters')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(serviceService.listServices).toHaveBeenLastCalledWith({}));
    expect(await screen.findByText('payments-api')).toBeInTheDocument();
  });

  it('offers the way out of an empty register and an empty link list', async () => {
    serviceService.listServices.mockResolvedValue({ count: 0, services: [] });
    renderPage();
    expect(await screen.findByText('No services registered yet')).toBeInTheDocument();
    expect(screen.getByText('Add the services you want to practise recovering — name, type, RTO and RPO.')).toBeInTheDocument();
    expect(screen.getByText('No dependencies recorded')).toBeInTheDocument();
    expect(screen.getByText(/Without links, a failure has no blast radius/)).toBeInTheDocument();
    expect(screen.getByText('No service selected')).toBeInTheDocument();
    expect(screen.getByText('Nothing to draw yet')).toBeInTheDocument();
  });

  it('shows the failure the API layer explained, and refetches on Retry', async () => {
    serviceService.listServices.mockRejectedValueOnce(
      apiErr('Cannot reach the RESTOREX API. Is the backend running on port 5000?', 0),
    );
    renderPage();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load this data');
    expect(alert).toHaveTextContent('Cannot reach the RESTOREX API');
    expect(screen.queryByText('payments-api')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(serviceService.listServices).toHaveBeenCalledTimes(2));
    expect(await ready()).toBeInTheDocument();
    expect(screen.getByText('payments-api')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('hides every write control from a viewer', async () => {
    Object.assign(auth, { canWrite: false, canDelete: false, role: 'viewer' });
    renderPage();
    expect(await ready()).toBeInTheDocument();
    expect(screen.getByText('Viewer access — read only')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add service' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add dependency' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Edit payments-api')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Delete payments-api')).not.toBeInTheDocument();
  });

  it('creates a service through the form, then refetches the register', async () => {
    serviceService.createService.mockResolvedValue({ service: { ...PAYMENTS, _id: 's9', name: 'search-api' } });
    renderPage();
    await ready();
    const callsBefore = serviceService.listServices.mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: 'Add service' }));
    fireEvent.change(screen.getByLabelText(/Service name/), { target: { value: 'search-api' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create service' }));

    await waitFor(() => expect(serviceService.createService).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'search-api', rto: 60, rpo: 15 }),
    ));
    await waitFor(() => expect(serviceService.listServices.mock.calls.length).toBeGreaterThan(callsBefore));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // the new row is selected, so its detail is fetched too
    expect(serviceService.getService).toHaveBeenCalledWith('s9');
  });

  it('edits the row that was opened, with the id in the URL path', async () => {
    serviceService.updateService.mockResolvedValue({ service: { ...LEDGER, rto: 45 } });
    renderPage();
    await ready();
    fireEvent.click(screen.getByLabelText('Edit ledger-db'));
    expect(screen.getByRole('dialog', { name: 'Edit ledger-db' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Service name/)).toHaveValue('ledger-db');
    expect(screen.getByLabelText(/RTO target/)).toHaveValue(1440);
    fireEvent.change(screen.getByLabelText(/RTO target/), { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(serviceService.updateService).toHaveBeenCalledWith(
      's2', expect.objectContaining({ name: 'ledger-db', rto: 45, rpo: 720 }),
    ));
  });

  it('puts the message the API rejected a field with back on that field', async () => {
    serviceService.createService.mockRejectedValue(
      apiErr('Validation failed', 400, { name: 'Service name must be unique' }),
    );
    renderPage();
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Add service' }));
    fireEvent.change(screen.getByLabelText(/Service name/), { target: { value: 'payments-api' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create service' }));
    expect(await screen.findByText('Service name must be unique')).toBeInTheDocument();
    expect(screen.getByLabelText(/Service name/).className).toContain('input-invalid');
    expect(screen.getByRole('dialog', { name: 'Add infrastructure service' })).toBeInTheDocument();
  });

  it('keeps the delete dialog open when the API refuses with a 409', async () => {
    serviceService.deleteService.mockRejectedValue(
      apiErr('Cannot delete: dependencies still reference this service', 409),
    );
    renderPage();
    await ready();
    fireEvent.click(screen.getByLabelText('Delete ledger-db'));
    expect(screen.getByRole('dialog', { name: 'Delete service' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete service' }));
    await waitFor(() => expect(serviceService.deleteService).toHaveBeenCalledWith('s2'));
    expect(await screen.findByRole('alert')).toHaveTextContent('dependencies still reference');
    expect(screen.getByRole('dialog', { name: 'Delete service' })).toBeInTheDocument();
  });

  it('loads a row detail with the links around it', async () => {
    renderPage();
    await ready();
    fireEvent.click(screen.getByText('payments-api'));
    expect(await screen.findByText('Depends on')).toBeInTheDocument();
    expect(serviceService.getService).toHaveBeenCalledWith('s1');

    const targets = document.querySelector('dl');
    expect(targets.textContent).toContain('RTO target');
    expect(targets.textContent).toContain('2 h');
    expect(targets.textContent).toContain('RPO target');
    expect(targets.textContent).toContain('15 min');
    expect(screen.getByRole('button', { name: 'ledger-db' })).toBeInTheDocument();
    expect(screen.getByText('No service depends on it.')).toBeInTheDocument();
    expect(screen.queryByText('No service selected')).not.toBeInTheDocument();
  });

  it('shows a recorded link as blast radius, and only calls a service isolated without one', async () => {
    dependencyService.listDependencies.mockResolvedValue({ count: 1, dependencies: [EDGE] });
    renderPage();
    await ready();
    expect(screen.getByText('fails ledger-db, affects payments-api')).toBeInTheDocument();
    expect(screen.getByLabelText('Remove dependency: payments-api depends on ledger-db')).toBeInTheDocument();
    expect(screen.getAllByText('Isolated')).toHaveLength(1); // mail-worker only
    expect(screen.getByRole('button', { name: 'Add dependency' })).toBeEnabled();
  });
});
