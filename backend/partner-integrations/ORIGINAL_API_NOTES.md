# Original notes on the partner integrations

Moved here from the main README. These routes do **not** exist in the running app; see README.md in this folder for why.

### Database Import

Import candidates from existing SQL or NoSQL databases with flexible field mapping.

**Supported Databases:**
- MySQL, PostgreSQL, Microsoft SQL Server, Oracle
- MongoDB

**Example: Import from MySQL**

```javascript
const response = await fetch('http://localhost:3001/integrations/database/import', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    config: {
      type: 'mysql',
      host: 'db.company.com',
      port: 3306,
      user: 'hr_user',
      password: 'secure_password',
      database: 'hr_system',
      candidatesTable: 'employees'
    },
    mapping: {
      email: 'work_email',
      firstName: 'first_name',
      lastName: 'last_name',
      phone: 'phone_number',
      resumeText: 'cv_text',
      skills: 'technical_skills'
    },
    tenantId: 'your-tenant-id',
    options: {
      parseResumes: true,  // Enable AI resume parsing
      limit: 100,
      whereClause: "status = 'active'"
    }
  })
});

const result = await response.json();
console.log(`Imported ${result.imported} candidates`);
```

### LinkedIn Integration

Sync job postings and source candidates from LinkedIn.

**Endpoints:**
```bash
POST /integrations/linkedin/jobs/import      # Import jobs from LinkedIn
POST /integrations/linkedin/candidates/search # Search LinkedIn candidates
POST /integrations/linkedin/candidates/import # Import candidates
POST /integrations/linkedin/jobs/post         # Post job to LinkedIn
```

**Example: Import LinkedIn Jobs**

```javascript
const response = await fetch('http://localhost:3001/integrations/linkedin/jobs/import', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    config: {
      clientId: 'your_linkedin_client_id',
      clientSecret: 'your_linkedin_client_secret',
      accessToken: 'your_linkedin_access_token',
      organizationId: 'your_org_id'
    },
    tenantId: 'your-tenant-id',
    options: {
      limit: 50,
      status: 'open'  // 'open', 'closed', or 'all'
    }
  })
});

const result = await response.json();
console.log(`Imported ${result.imported} jobs from LinkedIn`);
```

**Example: Search LinkedIn Candidates**

```javascript
const response = await fetch('http://localhost:3001/integrations/linkedin/candidates/search', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    config: {
      clientId: 'your_linkedin_client_id',
      clientSecret: 'your_linkedin_client_secret',
      accessToken: 'your_linkedin_access_token',
      organizationId: 'your_org_id'
    },
    searchCriteria: {
      keywords: 'Senior React Developer',
      location: 'San Francisco Bay Area',
      title: 'Software Engineer'
    },
    options: {
      limit: 20
    }
  })
});

const candidates = await response.json();
console.log(`Found ${candidates.length} matching candidates`);
```

### Workday Integration

Bi-directional sync with Workday HCM for job requisitions and candidates.

**Endpoints:**
```bash
POST /integrations/workday/jobs/import           # Import job requisitions
POST /integrations/workday/candidates/import     # Import candidates
POST /integrations/workday/applications/sync     # Sync application status
```

**Example: Import Workday Jobs**

```javascript
const response = await fetch('http://localhost:3001/integrations/workday/jobs/import', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    config: {
      tenantName: 'your_company',
      username: 'workday_api_user',
      password: 'workday_password',
      baseUrl: 'https://wd2-impl-services1.workday.com'
    },
    tenantId: 'your-tenant-id',
    options: {
      status: 'Open',
      limit: 100
    }
  })
});

const result = await response.json();
console.log(`Imported ${result.imported} job requisitions from Workday`);
```

**Example: Import Workday Candidates**

```javascript
const response = await fetch('http://localhost:3001/integrations/workday/candidates/import', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    config: {
      tenantName: 'your_company',
      username: 'workday_api_user',
      password: 'workday_password',
      baseUrl: 'https://wd2-impl-services1.workday.com'
    },
    tenantId: 'your-tenant-id',
    options: {
      jobRequisitionId: 'R-12345',  // Optional: filter by job
      limit: 50
    }
  })
});

const result = await response.json();
console.log(`Imported ${result.imported} candidates from Workday`);
```

**Example: Sync Application Status to Workday**

```javascript
const response = await fetch('http://localhost:3001/integrations/workday/applications/sync', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    config: {
      tenantName: 'your_company',
      username: 'workday_api_user',
      password: 'workday_password',
      baseUrl: 'https://wd2-impl-services1.workday.com'
    },
    applicationId: 'workera-application-id',
    workdayJobApplicationId: 'WD-JOB-APP-123',
    status: 'Interview'
  })
});

const result = await response.json();
console.log(result.success ? 'Status synced successfully' : 'Sync failed');
```

### Naukri.com Integration

India's largest job portal with comprehensive resume database and job posting capabilities.

**Endpoints:**
```bash
POST /integrations/naukri/jobs/post                    # Post job to Naukri
POST /integrations/naukri/applications/import          # Import applications
POST /integrations/naukri/candidates/search            # Search candidates
```

**Example: Post Job to Naukri**

```javascript
const response = await fetch('http://localhost:3001/integrations/naukri/jobs/post', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    config: {
      accountId: 'your_naukri_account_id',
      apiKey: 'your_naukri_api_key',
    },
    jobId: 'workera-job-id',
    tenantId: 'your-tenant-id'
  })
});

const result = await response.json();
console.log(result.success ? `Posted to Naukri: ${result.naukriJobId}` : result.error);
```

**Example: Search Naukri Candidates**

```javascript
const response = await fetch('http://localhost:3001/integrations/naukri/candidates/search', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    config: {
      accountId: 'your_naukri_account_id',
      apiKey: 'your_naukri_api_key',
    },
    searchCriteria: {
      keywords: 'Full Stack Developer',
      location: 'Bangalore',
      experience: '3-5 years',
      skills: ['React', 'Node.js', 'MongoDB'],
      education: 'Graduation'
    },
    tenantId: 'your-tenant-id',
    options: {
      limit: 50,
      parseResumes: true
    }
  })
});

const result = await response.json();
console.log(`Imported ${result.imported} candidates from Naukri`);
```

### Multi-Job-Board Integration

Post jobs and fetch candidates from 20+ major job boards worldwide with a single API call.

**Supported Platforms:**
- **Global**: Indeed, Monster, Glassdoor, CareerBuilder, ZipRecruiter, Dice, SimplyHired
- **India**: Naukri, Shine, TimesJobs, FoundIt (Monster India), Hirist, Instahyre, Cutshort, Apna, FreshersWorld
- **Tech-focused**: Stack Overflow Jobs, GitHub Jobs, AngelList/Wellfound

**Endpoints:**
```bash
POST /integrations/job-boards/post                     # Post to multiple boards
POST /integrations/job-boards/applications/fetch       # Fetch from multiple boards
POST /integrations/job-boards/candidates/search        # Search across boards
```

**Example: Post Job to Multiple Boards**

```javascript
const response = await fetch('http://localhost:3001/integrations/job-boards/post', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    configs: [
      {
        platform: 'indeed',
        apiKey: 'your_indeed_api_key',
      },
      {
        platform: 'monster',
        apiKey: 'your_monster_api_key',
        accountId: 'your_account_id'
      },
      {
        platform: 'shine',
        apiKey: 'your_shine_api_key'
      },
      {
        platform: 'timesjobs',
        apiKey: 'your_timesjobs_api_key',
        accountId: 'your_account_id'
      }
    ],
    jobId: 'workera-job-id',
    tenantId: 'your-tenant-id'
  })
});

const result = await response.json();
console.log(`Posted to ${result.successful.length} platforms: ${result.successful.join(', ')}`);
if (result.failed.length > 0) {
  console.log('Failed platforms:', result.failed);
}
```

**Example: Search Candidates Across Multiple Boards**

```javascript
const response = await fetch('http://localhost:3001/integrations/job-boards/candidates/search', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    configs: [
      { platform: 'indeed', apiKey: 'key1' },
      { platform: 'dice', apiKey: 'key2' },
      { platform: 'naukri', apiKey: 'key3', accountId: 'account123' },
      { platform: 'shine', apiKey: 'key4' }
    ],
    searchCriteria: {
      keywords: 'Python Developer Machine Learning',
      location: 'Remote',
      skills: ['Python', 'TensorFlow', 'PyTorch'],
      experienceYears: 5
    },
    tenantId: 'your-tenant-id',
    options: {
      limit: 100,  // Per platform
      parseResumes: true
    }
  })
});

const result = await response.json();
console.log(`Total imported: ${result.imported} candidates`);
console.log('Breakdown by platform:', result.byPlatform);
// Example output: { indeed: 45, dice: 32, naukri: 78, shine: 56 }
```

**Example: Fetch Applications from Multiple Boards**

```javascript
const response = await fetch('http://localhost:3001/integrations/job-boards/applications/fetch', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    configs: [
      { platform: 'indeed', apiKey: 'key1' },
      { platform: 'monster', apiKey: 'key2' },
      { platform: 'naukri', apiKey: 'key3', accountId: 'account123' }
    ],
    jobMapping: {
      indeed: 'indeed-job-id-12345',
      monster: 'monster-job-id-67890',
      naukri: 'naukri-job-id-abcde'
    },
    tenantId: 'your-tenant-id',
    options: {
      parseResumes: true
    }
  })
});

const result = await response.json();
console.log(`Total imported: ${result.imported} applications`);
console.log('By platform:', result.byPlatform);
```

### Integration Setup Notes

**LinkedIn API Setup:**
1. Create LinkedIn app at https://www.linkedin.com/developers/
2. Add required OAuth scopes: `r_liteprofile`, `r_organization_social`, `w_organization_social`
3. Generate access token for API calls

**Workday API Setup:**
1. Contact Workday administrator to create integration user
2. Grant permissions: `Recruiting`, `Job Applications`, `Job Requisitions`
3. Use REST API endpoints (not SOAP/XML)

**Database Security:**
- Use read-only database credentials when possible
- Enable SSL/TLS for database connections
- Store credentials in environment variables or secret manager
- Apply IP whitelisting for production databases
