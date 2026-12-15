// Module 4: a pipeline that lives in Git next to the code.
// Job type: Pipeline, "Pipeline script from SCM", Script Path:
//   pipelines/m4-from-scm.Jenkinsfile
//
// Before the first run, set up in Manage Jenkins:
//   Tools -> NodeJS installations -> Name: node-22, install automatically, 22.x
//   Credentials -> Username with password, ID: staging-db
//     (user inventory_staging, password from jenkins-lab/.env)
pipeline {
    agent any

    // Jenkins downloads Node.js onto the agent the first time and puts it on PATH.
    tools { nodejs 'node-22' }

    options {
        timestamps()
        buildDiscarder(logRotator(numToKeepStr: '10'))
    }

    stages {
        // No checkout stage: Declarative does "checkout scm" for you before
        // the first stage. GIT_COMMIT and GIT_BRANCH come from that checkout.
        stage('What did we check out?') {
            steps {
                sh '''
                    echo "branch: $GIT_BRANCH"
                    echo "commit: $GIT_COMMIT"
                    git log -3 --oneline
                    node --version && npm --version
                '''
            }
        }

        stage('Install dependencies') {
            steps {
                sh 'npm ci'                    // exact versions from package-lock.json
            }
        }

        stage('Unit tests') {
            steps {
                sh 'npm run test:ci'           // writes reports/unit-tests.xml
            }
        }

        stage('Coverage') {
            steps {
                // Fails the build if line coverage drops below 70% (see package.json "nyc").
                sh 'npm run coverage'
            }
        }

        stage('Using a credential') {
            steps {
                withCredentials([usernamePassword(credentialsId: 'staging-db',
                                                  usernameVariable: 'DB_USER',
                                                  passwordVariable: 'DB_PASS')]) {
                    // Single quotes: the shell expands $DB_PASS, Groovy never sees it.
                    // Jenkins masks the value as **** in the log.
                    sh 'echo "connecting as $DB_USER with password $DB_PASS"'
                }
            }
        }
    }

    post {
        always {
            junit 'reports/unit-tests.xml'
            recordCoverage(tools: [[parser: 'COBERTURA', pattern: 'reports/coverage/cobertura-coverage.xml']])
            archiveArtifacts artifacts: 'reports/**', allowEmptyArchive: true
        }
    }
}
