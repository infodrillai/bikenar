# SQL Server setup for Bikenar

This guide provisions a fresh `BikenarAuth` database and a read-only reporting role in the existing `FR8HODB` database. Run the SQL in SSMS on the instance hosting `FR8HODB`, using an account authorized to create databases and logins and manage database permissions. The instance must support SQL Server Authentication.

## 1. Create the database, logins, and reporting role

Open **New Query** in SSMS. Replace the three password placeholders with distinct strong passwords. If a password contains a single quote, escape it as two single quotes in the SQL string. Run this initial provisioning script once.

```sql
USE [master];
GO

CREATE DATABASE [BikenarAuth];
GO

CREATE LOGIN [bikenar_auth_operator]
    WITH PASSWORD = '<AUTH_OPERATOR_PASSWORD>', CHECK_POLICY = ON;

CREATE LOGIN [bikenar_auth_app]
    WITH PASSWORD = '<AUTH_APP_PASSWORD>', CHECK_POLICY = ON;

CREATE LOGIN [bikenar_report_reader]
    WITH PASSWORD = '<REPORT_READER_PASSWORD>', CHECK_POLICY = ON;
GO

USE [BikenarAuth];
GO

CREATE USER [bikenar_auth_operator] FOR LOGIN [bikenar_auth_operator];
CREATE USER [bikenar_auth_app] FOR LOGIN [bikenar_auth_app];

ALTER ROLE [db_owner] ADD MEMBER [bikenar_auth_operator];
GO

USE [FR8HODB];
GO

CREATE USER [bikenar_report_reader]
    FOR LOGIN [bikenar_report_reader] WITH DEFAULT_SCHEMA = [dbo];

CREATE ROLE [bikenar_report_readonly] AUTHORIZATION [dbo];

GRANT SELECT ON SCHEMA::[dbo] TO [bikenar_report_readonly];
DENY INSERT, UPDATE, DELETE, EXECUTE TO [bikenar_report_readonly];

ALTER ROLE [bikenar_report_readonly] ADD MEMBER [bikenar_report_reader];
GO
```

The reporting role can read tables and views in `FR8HODB.dbo`. The operator's `db_owner` membership applies only to `BikenarAuth`.

## 2. Configure the backend

In PowerShell, open the cloned repository and copy the [environment template](../backend/.env.example) if you need a new `.env` file.

```powershell
Set-Location backend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Set these values in `backend/.env`. Replace the host and port with your SQL instance's hostname and TCP port. Use the passwords from step 1.

```dotenv
DB_SERVER=your-sql-host
DB_PORT=1433
DB_NAME=FR8HODB
DB_USER=bikenar_report_reader
DB_PASSWORD="<REPORT_READER_PASSWORD>"

AUTH_DB_SERVER=your-sql-host
AUTH_DB_PORT=1433
AUTH_DB_NAME=BikenarAuth
AUTH_DB_USER=bikenar_auth_app
AUTH_DB_PASSWORD="<AUTH_APP_PASSWORD>"
```

Keep the operator password available for the setup command and store the two runtime passwords in the private backend environment file.

## 3. Bootstrap the first web admin

With the backend dependencies installed, run this from `backend`. The prompt takes the **operator SQL password** from step 1. The command applies the auth migrations and creates the `admin` web account.

```powershell
$env:AUTH_DB_OPERATOR_USER = 'bikenar_auth_operator'
$env:AUTH_DB_OPERATOR_PASSWORD = (
    [System.Net.NetworkCredential]::new('', (Read-Host 'Operator SQL password' -AsSecureString))
).Password
try {
    node auth/setup.js setup admin
} finally {
    Remove-Item Env:AUTH_DB_OPERATOR_USER, Env:AUTH_DB_OPERATOR_PASSWORD
}
```

Save the temporary web admin password printed by the command.

## 4. Grant runtime permissions

After the bootstrap succeeds, run this block in SSMS.

```sql
USE [BikenarAuth];
GO

GRANT SELECT, INSERT ON dbo.AuthUsers TO [bikenar_auth_app];
GRANT UPDATE ON dbo.AuthUsers (PasswordHash, MustChangePassword, IsActive, OutletScope)
    TO [bikenar_auth_app];
GRANT SELECT, INSERT, DELETE ON dbo.AuthGrants TO [bikenar_auth_app];
GRANT SELECT, INSERT, DELETE ON dbo.AuthSessions TO [bikenar_auth_app];
GO
```

Start Bikenar, sign in as `admin` with the temporary password, and change it when prompted. Open a report to verify access to `FR8HODB`.
