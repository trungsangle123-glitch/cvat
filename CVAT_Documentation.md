# CVAT: High-Level Architecture & Key Modules Documentation

## 1. **High-Level Architecture**

CVAT follows a **Django + Django REST Framework** architecture pattern with the following key layers:

### Backend Structure
```
cvat/
├── cvat/              # Django project configuration (urls.py, settings, wsgi)
├── cvat/apps/         # Django apps (modules)
│   └── engine/        # Main application (core business logic)
│   ├── iam/           # Identity and Access Management
│   └── ...            # Other apps (dataset_manager, quality_control, etc.)
├── manage.py          # Django management utility
└── docker-compose.yml # Service orchestration
```

### Request Flow
1. **UI Layer**: React/TypeScript frontend served from `/cvat-ui/`
2. **API Layer**: Django REST Framework with `DefaultRouter` registering 15+ ViewSets
3. **Authentication**: Token-based + Session authentication via `cvat/apps/iam/`
4. **Permission System**: IAM (Identity and Access Management) with organization-level permissions
5. **Task Queue**: Django-Q for background jobs (annotation, import, export operations)

### API Structure
```
API Endpoints (registered via DefaultRouter):
- /api/projects/          - Project management
- /api/tasks/             - Task management  
- /api/jobs/              - Job/annotation management
- /api/users/             - User management
- /api/server/            - Server status
- /api/issues/            - Issue tracking
- /api/comments/          - Comment system
- /api/labels/            - Label definitions
- /api/cloudstorages/     - Cloud storage integration
- /api/assets/            - Asset management
- /api/guides/            - Annotation guides
```

## 2. **Key Modules**

### Core Engine Module (`cvat/apps/engine`)

| Module | Purpose | Key Files |
|--------|---------|-----------|
| **Models** | Database schemas for projects, tasks, jobs, labels, users | `models.py` (~61KB) |
| **Views** | API endpoints using DRF ViewSets | `views.py` (~160KB) - 12+ ViewSets |
| **Serializers** | Request/response data transformation | `serializers.py` (~198KB) |
| **Filters** | Complex filtering for list endpoints | `filters.py` (~22KB) |
| **Permissions** | IAM-based access control | `permissions.py` (~57KB) |
| **URLs** | Router configuration + custom endpoints | `urls.py` (58 lines) |
| **Background Tasks** | Celery/django-rq job processing | `background.py` (60KB) |
| **Utilities** | Common helpers, caching, cloud providers | `utils.py` (8KB), `cloud_provider.py` (44KB) |

### Identity & Access Management (`cvat/apps/iam`)

- **Authentication**: Token-based, session, OAuth2 support
- **Permissions**: Organization-level and project-level IAM
- **Models**: User, Group, Role definitions
- **Middleware**: Request-scoped IAM context

### Dataset Management (`cvat/apps/dataset_manager`)

- Import/export in 20+ formats (COCO, YOLO, Pascal VOC, KITTI, MOT, etc.)
- Cloud storage integration (S3, Azure, Google Cloud)
- Dataset validation and conversion

### Quality Control (`cvat/apps/quality_control`)

- Review workflows and consensus algorithms
- Honeypot and ground truth checks
- Annotation review and approval

### Events & Collaboration (`cvat/apps/events`, `cvat/apps/organizations`)

- Real-time event system
- Organization hierarchy management
- Team collaboration features

## 3. **API Design**

### RESTful Conventions

**Base URL**: `/{domain}/api/`

**Versioning**: No explicit versioning in URLs (uses git branching strategy)

**HTTP Methods per Resource**:

| Resource | GET | POST | PUT/PATCH | DELETE |
|----------|-----|------|-----------|--------|
| Projects | List, Retrieve | Create | Update, Partial | Delete |
| Tasks | List, Retrieve | Create | Update, Partial | Delete |
| Jobs | List, Retrieve | Create | Update, Partial | Delete |
| Users | List, Retrieve | - | Update, Partial | Delete (admin) |

**Key Endpoints**:

- `GET /api/schema/` - OpenAPI schema generation
- `GET /api/swagger/` - Swagger UI documentation
- `GET /api/docs/` - ReDoc documentation
- `GET /api/projects/{id}/tasks/` - Nested task listing
- `POST /api/tasks/{id}/prelabel-review/import` - Prelabel import
- `GET /api/jobs/{id}/prelabel-review/frames` - Prelabel review frames

**Filtering & Search**:

- **Query parameters**: `?search=`, `?format=`, `?location=`, `?state=`
- **Complex filtering**: JSON format with `and`, `or`, `not` operators
- **Ordering**: `?ordering=id` or `?ordering=-id`
- **Pagination**: Default DRF pagination applied

**IAM Integration**:

- All ViewSets have `iam_supports_organization_params = True`
- Permission classes checked per-action (e.g., `ProjectPermission`, `TaskPermission`, `JobPermission`)
- Organization parameters passed via URL/query params: `?organization_id=1`

**Special Mixins Used**:

```python
# Example from ProjectViewSet
mixins.ListModelMixin,    # List endpoint
mixins.RetrieveModelMixin, # Detail endpoint  
mixins.CreateModelMixin,  # Create endpoint
mixins.UpdateModelMixin,  # Update endpoint
mixins.DestroyModelMixin, # Delete endpoint
PartialUpdateModelMixin,  # PATCH support
UploadMixin,              # File upload support
DatasetMixin,             # Dataset operations
BackupMixin,              # Backup/restore operations
```

### Example API Request

```http
GET /api/projects/?search=myproject&ordering=-id&format=json
Authorization: Token <token>
```

### Response Format

Standard DRF response structure:
```json
{
  "count": 12,
  "next": "http://...?page=2",
  "previous": null,
  "results": [{...}]
}
```

## 4. **Architecture Diagrams**

### Request Flow Diagram

```
Client Browser
     ↓ (REST API calls)
Django REST Framework
     ↓ (Permission checks)
IAM Middleware + Object-level Permissions
     ↓ (Business Logic)
Engine Views → Models → Services
     ↓ (Background Tasks)
Django-Q / Celery → Redis/RabbitMQ
     ↓ (Database)
PostgreSQL (projects, tasks, jobs, labels)
     ↓ (Storage)
MinIO / S3 / Local FS → Media files
```

### Key Data Models Relationships

```
Project 1:N Tasks
Task 1:N Jobs  
Job 1:1 Segment (annotation data)
Job N:M Comments
Job N:M Issues
User N:M Projects (assignee/owner)
```

## 5. **Development Notes**

- **Testing**: pytest + coverage, tests located in `cvat/apps/*/tests/`
- **API Documentation**: Auto-generated via `drf-spectacular` 
- **Database Migrations**: Django migrations in each app's `migrations/` directory
- **Background Processing**: django-rq with Redis broker
- **Static Files**: Collected via `nginx.conf` and served from `/static/`
- **Media Files**: Handled via Django's `MEDIA_ROOT` and `MEDIA_URL`

## 6. **How to Add New Features**

### Development Environment Setup

```bash
cd D:\Vinuni\cvat-day2

# Set up environment
python3 -m venv .venv
source .venv/bin/activate  # Linux/Mac
# .venv\Scripts\activate  # Windows

# Install dependencies
pip install -r cvat/requirements.txt
pip install -r cvat/requirements development.txt

# Run migrations
python manage.py migrate

# Start development server
python manage.py runserver
```

### Feature Integration Pattern

For backend features, add to:

```
cvat/apps/engine/
├── models.py       # New database models
├── serializers.py  # Data serialization
├── views.py        # API endpoints (ViewSet)
├── permissions.py  # Access control
├── urls.py         # Router registration
├── signals.py      # Event handlers
└── tests/          # Unit tests
```

**Example: Adding a new "Priority" field to Tasks**

**Step 1: Update `models.py`**
```python
# Add to Task model
priority = models.CharField(max_length=10, choices=PRIORITY_CHOICES, default='low')
```

**Step 2: Update `serializers.py`**
```python
# Add field to read/write serializers
class TaskWriteSerializer(ModelSerializer):
    class Meta:
        model = Task
        fields = ['priority', 'name', ...]
```

**Step 3: Update `urls.py`**
```python
router.register("tasks", views.TaskViewSet)  # Already done
```

**Step 4: Run migrations**
```bash
python manage.py makemigrations
python manage.py migrate
```

### Running Source Code

**Development Mode** (code changes reflected immediately):
```bash
python manage.py runserver
```

**Production Mode** (Docker):
```bash
docker compose up -d
docker compose down  # Stop
docker compose up    # Restart
```

**Check server logs**:
```bash
docker compose logs cvat_server
docker compose logs -f cvat_server  # Follow logs
```

### Testing Your Changes

```bash
# Run tests
python manage.py test cvat.apps.engine.tests

# API testing
curl -H "Authorization: Token <token>" http://localhost:8080/api/tasks/
```

### Key Integration Points

| Integration | Location | What to Modify |
|-------------|----------|----------------|
| **New API endpoint** | `views.py` + `urls.py` | Create ViewSet, register with Router |
| **New model** | `models.py` | Define model, run migrations |
| **New permission rule** | `iam/rules/` | Add `.json` permission files |
| **New frontend UI** | `cvat-ui/src/components` | Add React components |
| **Background task** | `rq.py` | Register new task function |

For complex features, check existing modules:
- `cvat/apps/engine/datasets.py` - Dataset handling
- `cvat/apps/engine/tasks.py` - Celery tasks
- `cvat/apps/iam/` - Authentication system

---

*Documentation generated from source code analysis of CVAT Community edition at commit f301e803a. For the latest API spec, visit `/api/schema/` or `/api/swagger/` after deployment.*