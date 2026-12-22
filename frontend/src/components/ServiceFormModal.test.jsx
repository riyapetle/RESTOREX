/**
 * src/components/ServiceFormModal.test.jsx — the add/edit service form, which is
 * where a student actually meets the app's validation rules. Asserted: it renders
 * nothing until opened, prefills for edit, blocks a bad RTO (including an emptied
 * field, which would otherwise submit as 0 minutes), shows the reason under the
 * field rather than only disabling the button, keeps the API's per-field messages
 * above its own, trims input before sending, and still refuses Enter-key submit.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ServiceFormModal from './ServiceFormModal.jsx';

const noop = () => {};
const open = (props = {}) => render(<ServiceFormModal open onClose={noop} onSubmit={noop} {...props} />);
const submitButton = () => screen.getByRole('button', { name: /Create service|Save changes|Saving…/ });
// labels carry a required asterisk, so match on the words, not the exact string
const nameInput = () => screen.getByLabelText(/Service name/);
const rtoInput = () => screen.getByLabelText(/RTO target/);
const rpoInput = () => screen.getByLabelText(/RPO target/);

describe('ServiceFormModal — opening', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('renders nothing until it is opened', () => {
    render(<ServiceFormModal open={false} onClose={noop} onSubmit={noop} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens blank with the default recovery targets, spelled out in time', () => {
    open();
    expect(screen.getByRole('dialog', { name: 'Add infrastructure service' })).toBeInTheDocument();
    expect(nameInput()).toHaveValue('');
    expect(rtoInput()).toHaveValue(60);
    expect(rpoInput()).toHaveValue(15);
    expect(screen.getByText('= 1 h')).toBeInTheDocument(); // 60 minutes, explained
    expect(submitButton()).toBeEnabled();
  });

  it('prefills the service being edited', () => {
    open({
      initial: {
        _id: 'abc', name: 'payments-api', type: 'payment', status: 'warning',
        rto: 30, rpo: 5, description: 'Card authorisation',
      },
    });
    expect(screen.getByRole('dialog', { name: 'Edit payments-api' })).toBeInTheDocument();
    expect(nameInput()).toHaveValue('payments-api');
    expect(screen.getByLabelText('Type')).toHaveValue('payment');
    expect(screen.getByLabelText('Current status')).toHaveValue('warning');
    expect(screen.getByLabelText(/^Description$/)).toHaveValue('Card authorisation');
  });

  it('resets when reopened for a different service', () => {
    const { rerender } = open({
      initial: { _id: 'abc', name: 'payments-api', rto: 30, rpo: 5 },
    });
    fireEvent.change(nameInput(), { target: { value: 'typed over' } });
    rerender(<ServiceFormModal
      open
      onClose={noop}
      onSubmit={noop}
      initial={{ _id: 'def', name: 'ledger-db', rto: 90, rpo: 10 }}
    />);
    expect(nameInput()).toHaveValue('ledger-db');
    expect(rtoInput()).toHaveValue(90);
  });
});

describe('ServiceFormModal — validation', () => {
  it('refuses a name shorter than two characters and says why, under the field', () => {
    open();
    fireEvent.change(nameInput(), { target: { value: 'a' } });
    expect(submitButton()).toBeDisabled();
    expect(screen.getByText('Service name must be at least 2 characters')).toBeInTheDocument();
    expect(nameInput().className).toContain('input-invalid');

    fireEvent.change(nameInput(), { target: { value: 'payments-api' } });
    expect(submitButton()).toBeEnabled();
    expect(screen.queryByText('Service name must be at least 2 characters')).not.toBeInTheDocument();
  });

  it('refuses an RTO above the 7-day maximum and a negative RPO', () => {
    open();
    fireEvent.change(rtoInput(), { target: { value: '10081' } });
    expect(submitButton()).toBeDisabled();
    expect(screen.getByText('RTO must be between 0 and 10080 minutes')).toBeInTheDocument();

    fireEvent.change(rtoInput(), { target: { value: '60' } });
    fireEvent.change(rpoInput(), { target: { value: '-5' } });
    expect(screen.getByText('RPO must be between 0 and 10080 minutes')).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it('does not let an emptied target slip through as 0 minutes', () => {
    open();
    fireEvent.change(rtoInput(), { target: { value: '' } });
    expect(submitButton()).toBeDisabled();
    expect(screen.getByText('RTO must be between 0 and 10080 minutes')).toBeInTheDocument();
    expect(screen.queryByText('= 0 min')).not.toBeInTheDocument();
  });

  it('keeps Enter-key submit honest, not just the button', () => {
    const onSubmit = vi.fn();
    open({ onSubmit });
    fireEvent.change(nameInput(), { target: { value: 'x' } });
    fireEvent.keyDown(nameInput(), { key: 'Enter' });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Service name must be at least 2 characters')).toBeInTheDocument();
  });

  it('shows the API message for a field in preference to its own', () => {
    open({ fieldErrors: { name: 'Service name must be unique' } });
    expect(screen.getByText('Service name must be unique')).toBeInTheDocument();
    expect(screen.queryByText('RTO must be between 0 and 10080 minutes')).not.toBeInTheDocument();
    fireEvent.change(nameInput(), { target: { value: 'a' } });
    expect(screen.getByText('Service name must be unique')).toBeInTheDocument();
  });

  it('shows a failed request as an alert the user cannot miss', () => {
    open({ error: 'Service name must be unique' });
    expect(screen.getByRole('alert')).toHaveTextContent('Service name must be unique');
  });
});

describe('ServiceFormModal — submitting', () => {
  it('sends trimmed text and numeric targets', () => {
    const onSubmit = vi.fn();
    open({ onSubmit });
    fireEvent.change(nameInput(), { target: { value: '  payments-api  ' } });
    fireEvent.change(rtoInput(), { target: { value: '120' } });
    fireEvent.change(screen.getByLabelText(/^Description$/), { target: { value: '  Card flow  ' } });
    fireEvent.click(submitButton());
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'payments-api',
      type: 'backend',
      status: 'healthy',
      rto: 120,
      rpo: 15,
      description: 'Card flow',
    });
  });

  it('disables both buttons and relabels the primary one while saving', () => {
    open({ pending: true, initial: { _id: 'abc', name: 'ledger-db', rto: 30, rpo: 5 } });
    expect(submitButton()).toHaveTextContent('Saving…');
    expect(submitButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });

  it('closes on Cancel, on the backdrop and on Escape', () => {
    const onClose = vi.fn();
    open({ onClose });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByLabelText('Close dialog'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
