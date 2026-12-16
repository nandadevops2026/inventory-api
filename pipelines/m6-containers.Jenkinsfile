// Module 6: containers do the work.
// Needs a node with the label "docker" whose user can run docker commands
// (in this lab: the RHEL agent from module 5, labelled "rhel docker").
//
// Compare with module 4: no NodeJS tool to install, no versions to manage on
// the agent. Each stage brings its own container image.
pipeline {
    agent { label 'docker' }

    options {
        timestamps()
        buildDiscarder(logRotator(numToKeepStr: '10'))
    }

    environment {
        IMAGE = "inventory-api:m6-${BUILD_NUMBER}"
        // Containers run as the agent's uid (-u 1002:1002 on rhel-vm), which has no
        // home folder inside node:22-alpine, so npm would try to write its cache to /.npm.
        // Keep npm's cache (and its logs) in the workspace instead. Jenkins passes this
        // variable into every container, so it covers both Node containers below.
        npm_config_cache = "${env.WORKSPACE}/.npm"
    }

    stages {
        stage('Unit tests in a Node container') {
            agent {
                docker {
                    image 'node:22-alpine'
                    reuseNode true      // same node and workspace as the top-level agent
                }
            }
            steps {
                sh 'node --version && npm ci && npm run test:ci && npm run coverage'
            }
            post {
                always {
                    junit 'reports/unit-tests.xml'
                    recordCoverage(tools: [[parser: 'COBERTURA', pattern: 'reports/coverage/cobertura-coverage.xml']])
                }
            }
        }

        stage('Integration tests with a throwaway PostgreSQL') {
            steps {
                script {
                    // A private network per build, so parallel builds never see each other's database.
                    def net = "ci-${env.BUILD_TAG}".replaceAll('[^A-Za-z0-9_.-]', '-').toLowerCase()
                    sh "docker network create ${net}"
                    try {
                        // withRun starts the container and removes it when the block ends.
                        docker.image('postgres:16-alpine').withRun(
                            "--network ${net} --network-alias db -e POSTGRES_DB=inventory -e POSTGRES_USER=ci -e POSTGRES_PASSWORD=ci"
                        ) { db ->
                            // -h 127.0.0.1: wait for the real server, not the temporary one used during init.
                            sh "until docker exec ${db.id} pg_isready -h 127.0.0.1 -U ci -d inventory; do sleep 1; done"

                            // Apply every migration, exactly as staging and prod will get them.
                            sh """
                                docker run --rm --network ${net} \
                                  -v "\$WORKSPACE/db/migrations:/flyway/sql:ro" \
                                  flyway/flyway:11 \
                                  -url=jdbc:postgresql://db:5432/inventory -user=ci -password=ci \
                                  -locations=filesystem:/flyway/sql migrate
                            """

                            // inside(): run steps in a container that shares the workspace.
                            docker.image('node:22-alpine').inside(
                                "--network ${net} -e DATABASE_URL=postgresql://ci:ci@db:5432/inventory"
                            ) {
                                sh 'npm run test:integration:ci'
                            }
                        }
                    } finally {
                        sh "docker network rm ${net} || true"
                    }
                }
            }
            post {
                always { junit allowEmptyResults: true, testResults: 'reports/integration-tests.xml' }
            }
        }

        stage('Build the image') {
            steps {
                sh '''
                    docker build \
                      --build-arg APP_VERSION=1.0.$BUILD_NUMBER \
                      --build-arg GIT_COMMIT=$(git rev-parse --short HEAD) \
                      --build-arg BUILD_NUMBER=$BUILD_NUMBER \
                      -t $IMAGE .
                    docker image ls inventory-api
                '''
            }
        }

        stage('Try the image') {
            steps {
                // The app's /health needs no database, so it can be checked alone.
                sh '''
                    docker run -d --name m6-$BUILD_NUMBER $IMAGE
                    for i in $(seq 1 15); do
                      status=$(docker inspect -f '{{.State.Health.Status}}' m6-$BUILD_NUMBER)
                      echo "health: $status"; [ "$status" = healthy ] && break; sleep 2
                    done
                    docker exec m6-$BUILD_NUMBER node -e "fetch('http://localhost:3000/version').then(r => r.text()).then(console.log)"
                    [ "$status" = healthy ]
                '''
            }
        }
    }

    post {
        always {
            sh 'docker rm -f m6-$BUILD_NUMBER 2>/dev/null || true'
        }
    }
}
