import { test, expect } from '@playwright/test';

const applicationId = '00000000-0000-4000-8000-000000000102';

async function mockSetupApi(page, onSubmit = async () => ({ submitted: true, application: { application_status: 'submitted' } })) {
  await page.route('**/api/v1/professionals/setup', async route => {
    const request = route.request();
    const body = request.postDataJSON();
    if (body.action === 'refresh_progress') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { application: null } }) });
      return;
    }
    if (body.action === 'submit_profile') {
      const result = await onSubmit(body);
      await route.fulfill({ status: result.status ?? 200, contentType: 'application/json', body: JSON.stringify(result.body ?? { data: result }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: {} }) });
  });
}

test.describe('professional application review and feedback (mocked browser)', () => {
  test('administrator requests changes and the queue item is removed after success', async ({ page }) => {
    let reviewPayload;
    await page.route('**/api/admin/marketplace/applications/' + applicationId, async route => {
      reviewPayload = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ application: { application_id: applicationId, application_status: 'changes_requested' } })
      });
    });
    await mockSetupApi(page);
    page.on('dialog', dialog => dialog.accept());

    await page.goto('/e2e-mocks/professional-application');
    const adminSection = page.getByRole('region', { name: 'Administrator review acceptance fixture' });
    await expect(adminSection.getByText('Amina Wanjiku — Natural hair specialist')).toBeVisible();
    await adminSection.getByLabel('Reviewer note (required when rejecting)').fill('Please clarify the studio location.');
    await adminSection.getByRole('button', { name: 'Request changes' }).click();

    await expect(adminSection.getByRole('status')).toContainText('Changes requested');
    await expect(adminSection.getByText('0 items awaiting action')).toBeVisible();
    expect(reviewPayload).toEqual({
      decision: 'request_changes',
      reviewer_note: 'Please clarify the studio location.'
    });
  });

  test('professional sees reviewer feedback and can resubmit after changes are requested', async ({ page }) => {
    let submitted = false;
    await mockSetupApi(page, async body => {
      submitted = true;
      expect(body).toMatchObject({
        action: 'submit_profile',
        professional_profile_id: '00000000-0000-4000-8000-000000000101'
      });
      return { submitted: true, application: { application_status: 'submitted' } };
    });
    page.on('dialog', dialog => dialog.accept());

    await page.goto('/e2e-mocks/professional-application');
    const providerSection = page.getByRole('region', { name: 'Professional application feedback acceptance fixture' });
    await expect(providerSection.getByText(/Please clarify your studio location and update the service area details/)).toBeVisible();
    await providerSection.getByRole('button', { name: 'Resubmit application' }).click();

    await expect(providerSection.getByRole('status')).toContainText('Profile submitted for platform review');
    expect(submitted).toBe(true);
  });

  test('a finally rejected application has no resubmission action', async ({ page }) => {
    await mockSetupApi(page);
    await page.goto('/e2e-mocks/professional-application?state=rejected');
    const providerSection = page.getByRole('region', { name: 'Professional application feedback acceptance fixture' });
    await expect(providerSection.getByRole('status')).toContainText('cannot be resubmitted');
    await expect(providerSection.getByRole('button', { name: /resubmit application/i })).toHaveCount(0);
  });

  test('administrator approval publishes the application through the mocked review API', async ({ page }) => {
    let decision;
    await page.route('**/api/admin/marketplace/applications/' + applicationId, async route => {
      decision = route.request().postDataJSON().decision;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ application: { application_id: applicationId, application_status: 'approved' } })
      });
    });
    await mockSetupApi(page);
    page.on('dialog', dialog => dialog.accept());

    await page.goto('/e2e-mocks/professional-application');
    const adminSection = page.getByRole('region', { name: 'Administrator review acceptance fixture' });
    await adminSection.getByRole('button', { name: 'Approve' }).click();
    await expect(adminSection.getByRole('status')).toContainText('Professional application approved');
    expect(decision).toBe('approve');
  });

  test('administrator final rejection requires feedback and records the reject decision', async ({ page }) => {
    let payload;
    await page.route('**/api/admin/marketplace/applications/' + applicationId, async route => {
      payload = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ application: { application_id: applicationId, application_status: 'rejected' } })
      });
    });
    await mockSetupApi(page);
    page.on('dialog', dialog => dialog.accept());

    await page.goto('/e2e-mocks/professional-application');
    const adminSection = page.getByRole('region', { name: 'Administrator review acceptance fixture' });
    await adminSection.getByLabel('Reviewer note (required when rejecting)').fill('The required credentials were not supplied.');
    await adminSection.getByRole('button', { name: 'Reject' }).click();
    await expect(adminSection.getByRole('status')).toContainText('Professional application rejected');
    expect(payload).toEqual({
      decision: 'reject',
      reviewer_note: 'The required credentials were not supplied.'
    });
  });

  test('an approved professional sees published status and no resubmission action', async ({ page }) => {
    await mockSetupApi(page);
    await page.goto('/e2e-mocks/professional-application?state=approved');
    const providerSection = page.getByRole('region', { name: 'Professional application feedback acceptance fixture' });
    await expect(providerSection.getByText('Your profile is approved.')).toBeVisible();
    await expect(providerSection.getByRole('button', { name: /submit profile for review|resubmit application/i })).toHaveCount(0);
  });
});
