# Local development: the whole stack, in a kind cluster, on one origin.
#
#   kind create cluster --config k8s/kind.yaml   # once per machine
#   tilt up                                      # per checkout
#
# The application is served at http://localhost:<port>, where <port> is 8500 for
# the main checkout and 8500+offset for a linked worktree. Everything — the SPA,
# the GraphQL endpoint, and the audio — comes through that one origin, which is
# why the backend carries no CORS configuration at all.
#
# --- Parallel worktrees -------------------------------------------------------
# Each git worktree runs its own stack, in its own namespace, on its own port,
# with its own Tilt UI on 10350+offset, against the same cluster. The mapping is
# derived by scripts/worktree-env.sh and read from here rather than recomputed,
# so Tilt and anything else that needs to know where a worktree lives cannot
# disagree. Tilt's own port is set from .envrc (TILT_PORT), because Tilt binds
# its web server before this file is evaluated.

# Pinned once, read by both local development and CI. The spike in this change
# verified these versions work together on kind.
CALICO_VERSION = "v3.32.1"
CNPG_CHART = "cnpg/cloudnative-pg"

# --- The container runtime, on both sides ------------------------------------
# Tilt builds images with whatever DOCKER_HOST points at, and kind loads them
# into the cluster with whatever KIND_EXPERIMENTAL_PROVIDER names. When those
# two disagree, the build succeeds, the load quietly finds nothing, and the
# cluster falls back to pulling `typelearn-backend` from Docker Hub — an
# ImagePullBackOff that says nothing about the cause. So say it here instead.
#
# See docs/development.md for the exports each runtime needs.
_provider = os.getenv("KIND_EXPERIMENTAL_PROVIDER", "docker")
_docker_host = os.getenv("DOCKER_HOST", "")
_builder_is_podman = "podman" in _docker_host

if _provider == "podman" and not _builder_is_podman:
    fail("kind is set to use podman (KIND_EXPERIMENTAL_PROVIDER=podman) but Tilt " +
         "builds through " + (_docker_host if _docker_host else "the docker daemon") +
         ", so images would never reach the cluster. Either export DOCKER_HOST to " +
         "podman's socket, or unset KIND_EXPERIMENTAL_PROVIDER to use docker for both. " +
         "See docs/development.md.")

if _provider != "podman" and _builder_is_podman:
    fail("Tilt builds through podman (DOCKER_HOST=" + _docker_host + ") but kind is " +
         "set to use " + _provider + ", so images would never reach the cluster. " +
         "Export KIND_EXPERIMENTAL_PROVIDER=podman to match. See docs/development.md.")

# --- The cluster this deploys into --------------------------------------------
# Tilt refuses remote clusters on its own, but every kind cluster on this machine
# looks equally local to it — so with another project's cluster selected, `tilt
# up` here would cheerfully deploy this stack into it, create a namespace, and
# leave a CNPG cluster behind. The runtime guard above exists for the same class
# of mistake: something that is quietly wrong rather than loudly broken.
ALLOWED_CONTEXT = os.getenv("TYPELEARN_KUBE_CONTEXT", "kind-typelearn")

if k8s_context() != ALLOWED_CONTEXT:
    fail("kubectl is pointed at '" + k8s_context() + "', not '" + ALLOWED_CONTEXT + "'. " +
         "This would deploy TypeLearn into that cluster. Run " +
         "`kubectl config use-context " + ALLOWED_CONTEXT + "`, or set TYPELEARN_KUBE_CONTEXT " +
         "if this project's cluster is named differently.")


# --- Build-image garbage collection ------------------------------------------
# Every live-reload rebuild retags the frontend/backend image and orphans the
# previous one. Left alone, weeks of `tilt up` pile up hundreds of dangling
# images (and, when a build is killed mid-run, buildkit working containers) that
# no `podman image prune` can reclaim until they age out. Tilt runs its own
# `docker`/`podman` prune after builds: drop dangling images and build cache
# older than 6h, but only once an hour and never in the first few builds of a
# session, so a rebuild loop still hits warm cache.
docker_prune_settings(
    disable=False,
    max_age_mins=360,
    num_builds=0,
    interval_hrs=1,
    keep_recent=2,
)


# --- Worktree identity --------------------------------------------------------
def _wt(field):
    return str(local("./scripts/worktree-env.sh %s" % field, quiet=True, echo_off=True)).strip()

SLUG = _wt("slug")
NAMESPACE = _wt("namespace")
PORT = int(_wt("port"))
OFFSET = int(_wt("offset"))
DB_PORT = int(_wt("db-port"))

# --- Debugging the backend ----------------------------------------------------
# The debugger attaches to the container, not to a copy of the application on the
# host. That is the whole point: the thing being stepped through is the image a
# deployment runs, with its environment, its database and the Gateway in front of
# it — nothing is reconstructed on a developer's machine, so nothing about the
# reconstruction can differ.
#
# TYPELEARN_DEBUG_BACKEND=1, most usefully in .envrc.local. The port moves per
# worktree like every other one, so two checkouts can each have a debugger
# attached. The stack comes up either way: nothing waits for a client.
DEBUG_BACKEND = os.getenv("TYPELEARN_DEBUG_BACKEND", "") not in ("", "0", "false")
DEBUG_PORT = int(os.getenv("TYPELEARN_DEBUG_PORT", str(5678 + OFFSET)))
# What .envrc should have put on TILT_PORT — reported so a mismatch (direnv not
# allowed, a stale shell) is visible rather than surfacing as a port collision.
TILT_PORT = _wt("tilt-port")

# --- Development mode ---------------------------------------------------------
# A plain `tilt up` brings up the stack a deployment gets: the images' `runtime`
# and `serve` stages, gunicorn with its three workers, nginx serving a built
# bundle, DJANGO_DEBUG off, ALLOWED_HOSTS without the development wildcard, and
# no development-only affordance switched on. That is the default because it is
# the thing that has to work — a mode nobody runs by accident is a mode whose
# breakage is found by a deployment rather than here.
#
# TYPELEARN_DEV_MODE=1, most usefully in .envrc.local, switches on everything
# that makes it pleasant to work in and that no deployment has: the `dev` and
# `build` stages, source synced into the pods, Vite's dev server and its hot
# reload, gunicorn --reload, DJANGO_DEBUG, a database role that may create the
# test database, and the buttons that run the suites in the pod.
#
# What neither mode changes is everything else: same cluster, same namespace,
# same port, same database, same chart. A deployment differs from development in
# its values, so these differ in their values too — otherwise the default would
# be a second arrangement rather than the one that ships.
#
# The cost of the default is the thing it is proving: nothing is synced into a
# pod, so every source edit is a full rebuild.
DEV_MODE = os.getenv("TYPELEARN_DEV_MODE", "") not in ("", "0", "false")

# The debugger implies it rather than conflicting with it: debugpy is a dev
# dependency, so the `runtime` image a deployment installs has none to attach to.
# Asking for the debugger is asking for the image that carries it.
if DEBUG_BACKEND and not DEV_MODE:
    print("TYPELEARN_DEBUG_BACKEND implies development mode — debugpy ships only in the dev image.")
    DEV_MODE = True

print("Worktree slug=%s namespace=%s mode=%s gateway=http://localhost:%d tilt=http://localhost:%s db=127.0.0.1:%d" % (SLUG, NAMESPACE, "development" if DEV_MODE else "production", PORT, TILT_PORT, DB_PORT))

# --- Cluster-scoped bootstrap, shared by every worktree -----------------------
# Installed only when missing, and never handed to Tilt: if Tilt owned these, a
# force-update would delete them, and every other worktree's stack would go with
# them. `kubectl apply` and `helm upgrade --install` are idempotent, so a version
# change still takes effect on the next `tilt up` without deleting a live object.

def _missing(query):
    return str(local(query, quiet=True, echo_off=True)).strip() == ""

# Each step is gated on the thing that step creates, never on something an
# earlier step happens to leave behind. Gating the Installation on its CRD looks
# equivalent and is not: the CRD arrives with the operator manifest, so an
# interrupted first run leaves the CRD present and every later run then skips
# applying the Installation — no CNI, every node NotReady, and every pod Pending
# behind a bootstrap that believes it already ran.
if _missing("kubectl get crd installations.operator.tigera.io --ignore-not-found -o name"):
    print("Installing the Tigera Operator (Calico %s) ..." % CALICO_VERSION)
    # Two manifests, and the order matters. Calico stopped shipping its CRDs
    # inside tigera-operator.yaml — at v3.32 that file defines none of them and
    # operator-crds.yaml defines all 32 — so applying only the operator leaves a
    # cluster with a Deployment and no `Installation` kind to give it. The next
    # line then fails with a bare NotFound, because `kubectl wait` errors on a
    # resource that does not exist rather than waiting for one to appear.
    #
    # This is invisible on an established cluster: the gate above skips the whole
    # block once the CRD is there, so only a fresh cluster — CI's, or a
    # developer's first run — ever executes it.
    local("kubectl apply --server-side -f https://raw.githubusercontent.com/projectcalico/calico/%s/manifests/operator-crds.yaml" % CALICO_VERSION)
    local("kubectl apply --server-side -f https://raw.githubusercontent.com/projectcalico/calico/%s/manifests/tigera-operator.yaml" % CALICO_VERSION)
    # A client that has already cached discovery will not see a new CRD:
    # applying the Installation in the same breath fails with `no matches for
    # kind "Installation"`. Wait for the CRD itself.
    local("kubectl wait --for=condition=Established --timeout=120s crd/installations.operator.tigera.io")

# Each of these waits twice, and the first wait is the one that is easy to leave
# out. `kubectl wait` errors immediately on a resource that does not exist rather
# than waiting for one to appear, and both objects below are created by the
# operator *after* it notices what was just applied — so waiting straight for the
# condition is a race against the operator's reconcile loop, lost with a bare
# NotFound that names the object and not the reason.
if _missing("kubectl get installation default --ignore-not-found -o name"):
    print("Installing Calico's CNI ...")
    local("kubectl apply -f k8s/calico-installation.yaml")
    local("kubectl wait --for=create --timeout=120s tigerastatus/calico")
    local("kubectl wait --for=condition=Available --timeout=600s tigerastatus/calico")

if _missing("kubectl get gatewayapi default --ignore-not-found -o name"):
    print("Enabling the Calico Gateway API ...")
    local("kubectl apply -f k8s/calico-gatewayapi.yaml")
    # Three waits, because three things have to arrive in order and none of them
    # is instant. Enabling Gateway API makes the operator install the Gateway API
    # CRDs, so at first the *type* does not exist — and kubectl fails discovery
    # ("the server doesn't have a resource type") rather than waiting, which
    # `--for=create` cannot rescue: it waits for an object of a type that is
    # already known. So wait for the CRD, then for the object, then for it to be
    # accepted.
    local("kubectl wait --for=create --timeout=300s crd/gatewayclasses.gateway.networking.k8s.io")
    local("kubectl wait --for=condition=Established --timeout=300s crd/gatewayclasses.gateway.networking.k8s.io")
    local("kubectl wait --for=create --timeout=300s gatewayclass/tigera-gateway-class")
    local("kubectl wait --for=condition=Accepted --timeout=600s gatewayclass/tigera-gateway-class")

if _missing("kubectl get crd clusters.postgresql.cnpg.io --ignore-not-found -o name"):
    print("Installing CloudNativePG ...")
    local("helm repo add cnpg https://cloudnative-pg.github.io/charts && helm repo update cnpg", quiet=True)
    local("helm upgrade --install cnpg %s --namespace cnpg-system --create-namespace --wait --timeout 6m" % CNPG_CHART)

# The shared media directory is written by a non-root container. Under a
# rootless container runtime that container's user maps to an unprivileged subuid
# which owns nothing on the host, so a directory it creates belongs to that
# subuid — and `chmod` needs ownership, not write permission on the parent, so
# the developer cannot chmod it afterwards, cannot delete what is inside it, and
# a recursive sweep here would simply fail.
#
# So create the directory Django writes into *before* the container can: made
# here it is owned by the developer, and world-writable so the container's user
# can still write into it. `clips` is where `Exercise.original_audio` lands
# (`upload_to='clips/'`); if that ever changes, this needs to change with it.
#
# `|| true` because a directory an older run already left behind may still be
# owned by the container's subuid, and failing the whole Tiltfile over a
# permission bit on a dev-only directory helps nobody.
local("mkdir -p data/media/clips && chmod 0777 data/media data/media/clips || true", quiet=True)

# --- Images -------------------------------------------------------------------
# CI builds the images once, loads them into its cluster, and runs `tilt ci` with
# CI_PREBUILT=1. Tilt only manages images it declares, so in that mode the
# undeclared refs deploy verbatim from what the cluster already has — the exact
# artifact CI tested, with no rebuild between testing and running.
CI_PREBUILT = os.getenv("CI_PREBUILT", "")

# The two stages differ by more than their contents: `build` runs Vite's dev
# server on 5173, `serve` runs nginx on 80, and the chart's probe follows the
# mode it is given. CI loads the candidate a deployment would run — the `serve`
# stage — so rendering it in dev mode probes a port that image never opens, and
# the pod stays unready until `tilt ci` times out. Follow the image instead: CI
# smoke-tests the frontend exactly as it ships, and a developer, whose Tilt
# builds the `build` stage below, still gets the dev server and hot reload.
# The default reaches the same conclusion from the other direction: it builds the
# `serve` stage on purpose, so only development mode — which builds `build` —
# renders the dev server.
FRONTEND_MODE = "dev" if DEV_MODE and not CI_PREBUILT else "serve"

if not CI_PREBUILT:
    docker_build(
        "typelearn-backend",
        context="./src/backend",
        dockerfile="./src/backend/Containerfile",
        # `runtime` is what a deployment installs, and so the default here.
        # Development mode builds `dev`, the same image plus the test
        # dependencies — which is why the pod has a pytest for the button below
        # to run, and why the default's pod does not.
        target="dev" if DEV_MODE else "runtime",
        # Development syncs source into the running pod. The default syncs
        # nothing: it runs the image as built, so a source edit is a rebuild —
        # an image that ships is not one whose contents can be replaced from
        # outside while it runs.
        live_update=[
            sync("./src/backend", "/app"),
            # The initContainer only runs at pod start, so a new migration would
            # otherwise sit unapplied until the pod restarted.
            run("python manage.py migrate --noinput", trigger=["./src/backend/**/migrations/*.py"]),
        ] if DEV_MODE else [],
    )

    docker_build(
        "typelearn-frontend",
        context="./src/frontend",
        dockerfile="./src/frontend/Containerfile",
        # `serve` is the bundle behind nginx, exactly as a deployment serves it.
        # Vite's dev server, and the hot reload the syncs below exist for, live
        # in `build` — a stage no deployment ever runs.
        target="build" if DEV_MODE else "serve",
        live_update=[
            # A dependency change is not something a sync can express, so it
            # falls back to a full rebuild. Tilt requires this to be the first
            # step: it is a guard on the steps below, not one of them.
            fall_back_on(["./src/frontend/package.json", "./src/frontend/package-lock.json"]),
            # Vite's own HMR takes it from here: the file lands in the container
            # and the browser updates without a pod restart or a page reload.
            sync("./src/frontend/src", "/app/src"),
            sync("./src/frontend/index.html", "/app/index.html"),
            sync("./src/frontend/vite.config.ts", "/app/vite.config.ts"),
            # What the typecheck button reads besides src/ and e2e/. Without
            # these a tsconfig edit forces a full rebuild, the fallback for a
            # file in the context that no sync claims.
            sync("./src/frontend/env.d.ts", "/app/env.d.ts"),
            sync("./src/frontend/tsconfig.json", "/app/tsconfig.json"),
            sync("./src/frontend/tsconfig.app.json", "/app/tsconfig.app.json"),
            sync("./src/frontend/tsconfig.vitest.json", "/app/tsconfig.vitest.json"),
            sync("./src/frontend/tsconfig.node.json", "/app/tsconfig.node.json"),
            # The suites the buttons below run live in the pod too, so a spec is
            # edited and re-run without a rebuild. Without these two lines a
            # change to either forces a full image build — Tilt's fallback for a
            # file in the context that no sync claims — which is a minute of
            # waiting to re-run a test that takes ten seconds.
            #
            # Note what a sync cannot do: it copies, it never deletes. A spec
            # file removed here stays in the pod and keeps being run until the
            # next full rebuild.
            sync("./src/frontend/e2e", "/app/e2e"),
            sync("./src/frontend/playwright.config.ts", "/app/playwright.config.ts"),
        ] if DEV_MODE else [],
    )

# --- Configuration ------------------------------------------------------------
# One .env, read by the cluster and by any management command run on the host. A
# new checkout gets a working one by copying the example, which carries no
# secret. The chart's values are generated from it below rather than written by
# hand, so .env stays the single file a developer edits.
if not os.path.exists(".env"):
    local("cp .env.example .env")

# A setting whose name ends one of these ways is a secret: it goes into the
# chart's `secrets` map, and so into a Secret, never into the ConfigMap. A suffix
# rule rather than a hand-kept list, so a setting added tomorrow is classified
# the moment it is named.
SECRET_SUFFIXES = ["_SECRET_KEY", "_PASSWORD", "_TOKEN", "_SECRET"]

def read_dotenv(path):
    """Split a dotenv file into (configuration, secrets)."""
    env = {}
    secrets = {}
    for line in str(read_file(path)).split("\n"):
        line = line.strip()
        if line == "" or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        is_secret = False
        for suffix in SECRET_SUFFIXES:
            if key.endswith(suffix):
                is_secret = True
        if is_secret:
            secrets[key] = value.strip()
        else:
            env[key] = value.strip()
    return env, secrets

ENV, SECRETS = read_dotenv(".env")

# .env is a development file — DEBUG on, and a wildcard in ALLOWED_HOSTS so
# anything can reach the backend — and it is also read by management commands run
# on the host, so it keeps saying that. Outside development mode these two are
# overridden here instead, rather than asking a developer to edit .env and
# remember to put it back.
#
# The host list narrows rather than only DEBUG flipping: a wildcard would hide
# exactly the class of misconfiguration the default exists to catch. The two
# spellings left are the ones really sent — the Gateway forwards the browser's
# Host (localhost:PORT, and Django ignores the port), and the probes send a fixed
# Host of their own.
if not DEV_MODE:
    ENV["DJANGO_DEBUG"] = "false"
    ENV["DJANGO_ALLOWED_HOSTS"] = "localhost,127.0.0.1"

# The chart is secure by default: it tells Django every request arrived over
# HTTPS, so cookies are marked Secure and a browser would not send them back over
# http://localhost. This cluster has no certificate, in either mode, so the one
# thing that always differs from a deployment is that it says so. Set after .env
# is read, so a stale line there cannot put the secure default back.
ENV["DJANGO_BEHIND_HTTPS_PROXY"] = "false"

# --- The stack ----------------------------------------------------------------
# One chart, rendered here with development values and by a deployment with its
# own. The templates a developer exercises every day are the templates a
# deployment installs — which is the property this whole arrangement exists for.
#
# Note what is no longer here: the three placeholders the kustomize output used
# to have rewritten into it by string replacement. They are values now, so the
# class of bug where a renderer stripped the quotes from a port and Kubernetes
# rejected a number is not fixed but impossible.
VALUES = {
    # Tilt rewrites these refs to the images it just built. The tags matter only
    # in CI_PREBUILT mode, where Tilt rewrites nothing and the cluster must
    # already hold exactly these names.
    "image": {
        "backend": {"repository": "typelearn-backend", "tag": "latest"},
        "frontend": {"repository": "typelearn-frontend", "tag": "latest"},
    },
    "backend": {
        # Empty means the image's own CMD — gunicorn with three workers, what a
        # deployment runs. Development mode replaces it to add --reload, so
        # Tilt's synced source takes effect without a pod restart.
        "command": ["gunicorn", "typelearn.wsgi:application", "--bind", "0.0.0.0:8000", "--reload"] if DEV_MODE else [],
        # Under a debugger the chart ignores the command above and runs Django's
        # own server single-process instead; see chart/values.yaml for why.
        "debug": {"enabled": DEBUG_BACKEND, "port": 5678},
    },
    # The dev server, and the port the browser really reaches the Gateway on so
    # Vite's HMR websocket connects — except in CI, which loaded the `serve`
    # stage: see FRONTEND_MODE.
    "frontend": {"mode": FRONTEND_MODE, "hmrClientPort": str(PORT)},
    # pytest-django creates and drops its own test database on every run, so
    # development mode's role may create databases. A deployment's may not, and
    # neither may the default's.
    "postgres": {"allowCreateDatabase": DEV_MODE},
    # The node path kind mounts the host's media directory onto, shared by every
    # worktree so the corpus is ingested once rather than per checkout.
    "media": {"hostPath": "/media"},
    "worktree": {"slug": SLUG},
    # The bootstrap above installs every prerequisite and waits for it, so the
    # chart's check has nothing left to catch here — and `helm template`, which
    # is what Tilt runs, cannot see the cluster's APIs to satisfy it anyway.
    "prerequisiteChecks": False,
    "env": ENV,
    "secrets": SECRETS,
}

# The chart is the stack; k8s/ is what the cluster needs before the stack, and a
# version bump in either should reload this file.
watch_file("chart")
watch_file("k8s")
local("mkdir -p .tilt", quiet=True)
local("cat > .tilt/values.yaml <<'TILT_VALUES_EOF'\n%s\nTILT_VALUES_EOF" % str(encode_yaml(VALUES)), quiet=True)

if NAMESPACE != "default":
    k8s_yaml(encode_yaml({
        "apiVersion": "v1",
        "kind": "Namespace",
        "metadata": {"name": NAMESPACE},
    }))

k8s_yaml(helm("chart", name="typelearn", namespace=NAMESPACE, values=[".tilt/values.yaml"]))

# --- Resources ----------------------------------------------------------------
k8s_resource(
    new_name="postgres",
    objects=["postgres:cluster"],
    labels=["data"],
)
# The Secret is listed only when .env actually holds one: naming an object the
# chart did not render fails the Tiltfile rather than being ignored.
BACKEND_OBJECTS = ["backend-env:configmap", "media-%s:persistentvolume" % SLUG, "media:persistentvolumeclaim"]
if SECRETS:
    BACKEND_OBJECTS.append("backend-secrets:secret")

k8s_resource(
    "backend",
    objects=BACKEND_OBJECTS,
    resource_deps=["postgres"],
    port_forwards=[port_forward(DEBUG_PORT, 5678, name="debug")] if DEBUG_BACKEND else [],
    labels=["app"],
)
k8s_resource("frontend", labels=["app"])
# Stock nginx over the media volume, read-only. Tilt builds nothing for it — the
# image is pulled, and its configuration is a ConfigMap the chart renders — but
# it is the thing that serves every clip, so it belongs on the board with the
# rest of the application rather than in "uncategorized".
k8s_resource(
    "media-server",
    objects=["media-server-conf:configmap"],
    labels=["app"],
)
k8s_resource(
    new_name="networking",
    objects=["typelearn-gateway:gateway", "typelearn:httproute"],
    labels=["gateway"],
)
if NAMESPACE != "default":
    k8s_resource(new_name="namespace", objects=["%s:namespace" % NAMESPACE], labels=["setup"])

# --- Reaching the stack -------------------------------------------------------
# The Envoy Service is created by the controller in the tigera-gateway namespace,
# named after the Gateway it belongs to. Forward the one owned by THIS worktree.
#
# Note what is deliberately not waited for: the Gateway never reports
# Programmed=True on kind, because its Service is a LoadBalancer and kind has no
# controller to assign an address. The data path works regardless, so gating on
# that condition would hang forever.
local_resource(
    "gateway-forward",
    serve_cmd="""
        for i in $(seq 1 60); do
          SVC=$(kubectl get svc -n tigera-gateway \
            -l gateway.envoyproxy.io/owning-gateway-name=typelearn-gateway,gateway.envoyproxy.io/owning-gateway-namespace=%s \
            -o jsonpath='{.items[0].metadata.name}' --ignore-not-found 2>/dev/null)
          [ -n "$SVC" ] && break
          echo "waiting for the Envoy service ($i)..."; sleep 3
        done
        kubectl port-forward -n tigera-gateway "svc/$SVC" %d:80
    """ % (NAMESPACE, PORT),
    resource_deps=["backend", "frontend", "media-server"],
    links=[link("http://localhost:%d" % PORT, "TypeLearn")],
    labels=["gateway"],
)

# --- The database, on the host ------------------------------------------------
# The suite that counts runs in the pod ("Run backend tests" below) and in CI,
# inside the image that ships. This forward exists for the editor: VS Code's
# Testing view runs pytest on the host, so with the database reachable there, a
# breakpoint in a test is an ordinary breakpoint — no second debugging
# arrangement to remember, no attach step, and one test can be run on its own.
#
# The credentials are written where the editor can read them rather than left
# for a developer to copy out of a Secret by hand. .tilt/ is git-ignored and
# tiltignored, so the file is neither committed nor watched — and it is outside
# the backend's build context, so writing it neither triggers a rebuild nor ends
# up inside an image.
#
# PGSSLMODE=disable is not incidental, and removing it breaks the suite in a way
# that looks like anything but TLS. CNPG serves TLS; a TLS client that
# disconnects leaves Postgres resetting the connection, and `kubectl
# port-forward` treats a reset as fatal for the WHOLE forward rather than for
# that one connection. With TLS on, exactly one connection ever succeeds:
# pytest creates its test database, the forward dies with "lost connection to
# pod", and all 40 tests then error on a connection refused. Plaintext over a
# loopback forward to a local cluster gives up nothing to keep it alive.
#
# Outside development mode it still comes up, but only as a connection to look at
# the database with: the role there cannot create databases, so the editor's test
# runs — which start by creating one — are refused. That is the deployment's
# behaviour, faithfully reproduced.
#
# Not in CI. `tilt ci` waits for every resource to be ready, and this one exists
# only to serve an editor that CI does not have — so there it would be one more
# thing that can fail a run for a reason unrelated to the change under test.
if not CI_PREBUILT:
  local_resource(
    "postgres-forward",
    serve_cmd="""
        for i in $(seq 1 60); do
          kubectl get secret postgres-app -n NAMESPACE >/dev/null 2>&1 && break
          echo "waiting for the database's credentials ($i)..."; sleep 3
        done
        umask 077
        mkdir -p .tilt
        {
          echo "# Generated by Tilt, for the editor's Testing view. Valid only"
          echo "# while postgres-forward is running; nothing in the cluster"
          echo "# reads it, and .tilt/ is git-ignored."
          echo "POSTGRES_HOST=127.0.0.1"
          echo "POSTGRES_PORT=DBPORT"
          echo "POSTGRES_DB=$(kubectl get secret postgres-app -n NAMESPACE -o jsonpath='{.data.dbname}' | base64 -d)"
          echo "POSTGRES_USER=$(kubectl get secret postgres-app -n NAMESPACE -o jsonpath='{.data.username}' | base64 -d)"
          echo "POSTGRES_PASSWORD=$(kubectl get secret postgres-app -n NAMESPACE -o jsonpath='{.data.password}' | base64 -d)"
          echo "PGSSLMODE=disable"
        } > .tilt/backend-test.env
        kubectl port-forward -n NAMESPACE svc/postgres-rw DBPORT:5432
    """.replace("NAMESPACE", NAMESPACE).replace("DBPORT", str(DB_PORT)),
    # Green only once the port actually answers, so a test run started the
    # moment Tilt goes green is not racing the forward.
    readiness_probe=probe(
        period_secs=5,
        tcp_socket=tcp_socket_action(port=DB_PORT, host="127.0.0.1"),
    ),
    resource_deps=["postgres"],
    labels=["data"],
  )

# --- Buttons ------------------------------------------------------------------
# A management command runs in the pod, against the environment it really has —
# the forward above is for the editor's test runs and nothing else. These are the
# supported way to run one.
def in_backend_pod(script):
    return [
        "sh", "-c",
        """
        POD=$(kubectl get pod -n %s -l app=backend -o jsonpath='{.items[0].metadata.name}')
        %s
        """ % (NAMESPACE, script),
    ]

load("ext://uibutton", "cmd_button")

cmd_button(
    "backend:migrate",
    resource="backend",
    text="Apply migrations",
    icon_name="storage",
    argv=in_backend_pod('kubectl exec -n %s "$POD" -- python manage.py migrate --noinput' % NAMESPACE),
)

# Development mode only: the default installs the `runtime` stage, which carries
# no pytest, and the `serve` stage, which is nginx and carries no npm. Offering a
# button that cannot run is worse than not offering it.
if DEV_MODE:
  cmd_button(
    "backend:pytest",
    resource="backend",
    text="Run backend tests",
    icon_name="science",
    argv=in_backend_pod('kubectl exec -n %s "$POD" -- pytest' % NAMESPACE),
  )

# The frontend's suites run in the pod for the reason the backend's do: the
# environment they run in is the image that ships, not one assembled on a
# developer's machine. The `build` stage carries node_modules and the Playwright
# browser, so both have everything they need already.
def in_frontend_pod(script):
    return [
        "sh", "-c",
        """
        POD=$(kubectl get pod -n %s -l app=frontend -o jsonpath='{.items[0].metadata.name}')
        %s
        """ % (NAMESPACE, script),
    ]

if DEV_MODE:
  cmd_button(
    "frontend:vitest",
    resource="frontend",
    text="Run frontend tests",
    icon_name="science",
    argv=in_frontend_pod('kubectl exec -n %s "$POD" -- npm run test' % NAMESPACE),
  )

# The type check, which CI runs as a job of its own, next to the unit suite.
# Neither Vite nor Vitest checks types, so this is the only thing that does.
if DEV_MODE:
  cmd_button(
    "frontend:typecheck",
    resource="frontend",
    text="Type-check frontend",
    icon_name="spellcheck",
    argv=in_frontend_pod('kubectl exec -n %s "$POD" -- npm run typecheck' % NAMESPACE),
  )

# Two flags, both of which the suite needs *here* and nowhere else.
#
# E2E_PORT points Playwright at the dev server this pod is already running, so
# it reuses that rather than starting a second one. Starting a second Vite in
# the container exhausts its thread limit before a single test runs, and what
# that looks like is not "too many threads" but every test failing with a
# browser that closed — an hour of looking in the wrong place.
#
# --workers=1 because the parallel default runs one Chromium per core, and this
# container cannot carry them: the run dies partway through with SIGKILL. The
# whole suite takes about ten seconds serialised, so there is nothing to win by
# fixing it.
if DEV_MODE:
  cmd_button(
    "frontend:playwright",
    resource="frontend",
    text="Run browser tests",
    icon_name="travel_explore",
    argv=in_frontend_pod(
        'kubectl exec -n %s "$POD" -- env E2E_PORT=5173 npx playwright test --workers=1' % NAMESPACE
    ),
  )

# Ingestion reads the corpus mounted by k8s/kind.yaml and writes the selected
# clips into the shared media volume. Minutes long and only needed when the
# catalog is empty, so it is a button rather than part of coming up. Confirmation
# because it is long and writes into storage every worktree reads.
cmd_button(
    "backend:ingest",
    resource="backend",
    text="Ingest the corpus",
    icon_name="library_music",
    requires_confirmation=True,
    # Rendered from the same chart as everything else — one description of the
    # Job, not a second copy that drifts. It is applied straight to the cluster
    # rather than handed to Tilt or to Helm: Tilt would treat it as part of the
    # stack and re-run it on every change, and a Job's spec is immutable, so a
    # `helm upgrade` carrying one fails the moment it already exists.
    #
    # The image comes from the running Deployment, because that ref is
    # guaranteed present in the cluster: Tilt has already rewritten it to the tag
    # it built, and in CI_PREBUILT mode it is whatever CI loaded.
    # Built with .replace() rather than %-formatting: the script needs shell
    # parameter expansions like ${IMAGE%%:*}, and Starlark's % operator would eat
    # them on the way through.
    argv=["sh", "-c", """
        set -e
        IMAGE=$(kubectl get deployment backend -n NS -o jsonpath='{.spec.template.spec.containers[0].image}')
        case "$IMAGE" in
          *:*) REPO="${IMAGE%%:*}"; TAG="${IMAGE##*:}" ;;
          *)   REPO="$IMAGE";       TAG="latest" ;;
        esac
        kubectl delete job ingest -n NS --ignore-not-found
        helm template typelearn chart --namespace NS \
          --values .tilt/values.yaml \
          --set ingest.enabled=true \
          --set ingest.corpusHostPath=/corpus \
          --set-string image.backend.repository="$REPO" \
          --set-string image.backend.tag="$TAG" \
          --show-only templates/ingest-job.yaml | kubectl apply -n NS -f -
        kubectl wait --for=condition=Ready pod -l job-name=ingest -n NS --timeout=120s || true
        kubectl logs -n NS -f job/ingest
    """.replace("NS", NAMESPACE)],
)
