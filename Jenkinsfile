// Module 7 capstone: the full delivery pipeline for inventory-api.
// Job type: Multibranch Pipeline (it reads this file from every branch).
//
//   every branch    checks -> unit tests -> integration tests -> image build
//   main only       push -> deploy staging -> smoke test -> approval
//                   -> back up, migrate and deploy prod -> smoke test
//
// Needs (module 4 and 6 set-up): a node labelled "docker", the registry and
// the two databases from jenkins-lab/docker-compose.yml, and the
// credentials github-token, staging-db and prod-db.
pipeline {
    agent { label 'docker' }

    options {
        timestamps()
        timeout(time: 60, unit: 'MINUTES')
        buildDiscarder(logRotator(numToKeepStr: '20'))
        disableConcurrentBuilds()          // never two deployments at once
    }

    parameters {
        booleanParam(name: 'SKIP_INTEGRATION', defaultValue: false,
                     description: 'Skip the PostgreSQL integration tests (emergency use only)')
    }

    environment {
        APP      = 'inventory-api'
        REGISTRY = 'localhost:5000'
        VERSION  = "1.0.${BUILD_NUMBER}"
    }

    stages {
        stage('Prepare') {
            steps {
                script {
                    env.SHORT_SHA = sh(script: 'git rev-parse --short HEAD', returnStdout: true).trim()
                    env.IMAGE     = "${REGISTRY}/${APP}:${VERSION}-${SHORT_SHA}"
                    env.CI_NET    = "ci-${BUILD_TAG}".replaceAll('[^A-Za-z0-9_.-]', '-').toLowerCase()
                    currentBuild.description = env.IMAGE
                }
                echo "Branch ${BRANCH_NAME}, building ${IMAGE}"
            }
        }

        stage('Checks') {
            parallel {
                stage('Unit tests and coverage') {
                    agent { docker { image 'node:22-alpine'; reuseNode true } }
                    steps {
                        sh 'npm ci'
                        sh 'npm run test:ci'
                        sh 'npm run coverage'
                    }
                    post {
                        always {
                            junit 'reports/unit-tests.xml'
                            recordCoverage(tools: [[parser: 'COBERTURA', pattern: 'reports/coverage/cobertura-coverage.xml']])
                        }
                    }
                }
                stage('Migration checks') {
                    steps {
                        // Multibranch clones only this branch. Fetch main too, so the
                        // script can prove no merged migration was edited.
                        withCredentials([gitUsernamePassword(credentialsId: 'github-token')]) {
                            sh 'git fetch --no-tags origin +refs/heads/main:refs/remotes/origin/main'
                        }
                        sh 'scripts/check-migrations.sh'
                    }
                }
                stage('Dependency audit') {
                    agent { docker { image 'node:22-alpine'; reuseNode true } }
                    steps {
                        // Production dependencies only; fail on high or critical findings.
                        sh 'npm audit --omit=dev --audit-level=high'
                    }
                }
            }
        }

        stage('Integration tests') {
            when { not { expression { params.SKIP_INTEGRATION } } }
            steps {
                sh 'docker network create $CI_NET'
                script {
                    docker.image('postgres:16-alpine').withRun(
                        "--network ${CI_NET} --network-alias db -e POSTGRES_DB=inventory -e POSTGRES_USER=ci -e POSTGRES_PASSWORD=ci"
                    ) { db ->
                        sh "until docker exec ${db.id} pg_isready -h 127.0.0.1 -U ci -d inventory; do sleep 1; done"
                        sh '''
                            docker run --rm --network $CI_NET \
                              -v "$WORKSPACE/db/migrations:/flyway/sql:ro" \
                              flyway/flyway:11 \
                              -url=jdbc:postgresql://db:5432/inventory -user=ci -password=ci \
                              -locations=filesystem:/flyway/sql migrate validate
                        '''
                        docker.image('node:22-alpine').inside(
                            "--network ${CI_NET} -e DATABASE_URL=postgresql://ci:ci@db:5432/inventory"
                        ) {
                            sh 'npm run test:integration:ci'
                        }
                    }
                }
            }
            post {
                always {
                    junit allowEmptyResults: true, testResults: 'reports/integration-tests.xml'
                    sh 'docker network rm $CI_NET || true'
                }
            }
        }

        stage('Build image') {
            steps {
                sh '''
                    docker build \
                      --build-arg APP_VERSION=$VERSION \
                      --build-arg GIT_COMMIT=$SHORT_SHA \
                      --build-arg BUILD_NUMBER=$BUILD_NUMBER \
                      -t $IMAGE .
                '''
            }
        }

        // Everything below happens only for main. Feature branches stop at a
        // tested image, which is what a reviewer needs before merging.
        stage('Push image') {
            when { branch 'main' }
            steps { sh 'docker push $IMAGE' }
        }

        stage('Deploy to staging') {
            when { branch 'main' }
            steps {
                withCredentials([usernamePassword(credentialsId: 'staging-db',
                                                  usernameVariable: 'DB_USER',
                                                  passwordVariable: 'DB_PASS')]) {
                    sh 'scripts/deploy.sh staging'
                }
                sh 'scripts/smoke-test.sh staging $SHORT_SHA'
            }
        }

        stage('Approve production') {
            when { branch 'main' }
            steps {
                // Note: this waits while holding the "docker" executor. Module 7
                // shows how to move the approval outside any agent.
                timeout(time: 2, unit: 'HOURS') {
                    input message: "Staging is running ${IMAGE}. Deploy it to production?",
                          ok: 'Deploy to production'
                }
            }
        }

        stage('Deploy to production') {
            when { branch 'main' }
            steps {
                withCredentials([usernamePassword(credentialsId: 'prod-db',
                                                  usernameVariable: 'DB_USER',
                                                  passwordVariable: 'DB_PASS')]) {
                    sh 'scripts/deploy.sh prod'
                }
                sh 'scripts/smoke-test.sh prod $SHORT_SHA'
            }
            post {
                // Keep the pre-migration backup with the build that made it.
                always { archiveArtifacts artifacts: 'backups/*.sql', allowEmptyArchive: true }
            }
        }
    }

    post {
        success { echo "Done: ${IMAGE}" }
        failure { echo "Failed in stage: check the stage view. Image: ${env.IMAGE}" }
        cleanup {
            sh 'docker image rm $IMAGE 2>/dev/null || true'
            cleanWs()
        }
    }
}
