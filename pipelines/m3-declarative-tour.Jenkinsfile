// Module 3: a tour of Declarative Pipeline syntax.
// Each block below is one directive. Run it a few times with different
// parameters and watch how the stage view changes.
pipeline {
    agent any

    // Build-wide settings.
    options {
        timestamps()                                    // time on every log line
        timeout(time: 15, unit: 'MINUTES')              // kill a stuck build
        buildDiscarder(logRotator(numToKeepStr: '10'))  // keep the last 10 builds
        disableConcurrentBuilds()                       // one build at a time
    }

    // "Build with Parameters". The first build has no form yet: Jenkins
    // learns the parameters by running the Jenkinsfile once.
    parameters {
        choice(name: 'TARGET_ENV', choices: ['dev', 'staging', 'prod'], description: 'Where to pretend to deploy')
        booleanParam(name: 'RUN_SLOW_TESTS', defaultValue: false, description: 'Run the slow test stage')
        string(name: 'RELEASE_NOTE', defaultValue: 'routine release', description: 'Shown in the summary')
    }

    // Variables for every stage. credentials() would fetch a secret here.
    environment {
        APP_NAME = 'inventory-api'
        VERSION  = "1.0.${BUILD_NUMBER}"
    }

    stages {
        stage('Prepare') {
            steps {
                echo "Building ${APP_NAME} ${VERSION} for ${params.TARGET_ENV}"
                script {
                    // A script block lets you drop into Groovy for one step.
                    currentBuild.description = "${params.TARGET_ENV}: ${params.RELEASE_NOTE}"
                }
            }
        }

        stage('Tests') {
            // Branches of a parallel stage run at the same time, on free executors.
            parallel {
                stage('Fast tests') {
                    steps { sh 'echo running fast tests; sleep 3' }
                }
                stage('Slow tests') {
                    when { expression { params.RUN_SLOW_TESTS } }   // skipped unless ticked
                    steps { sh 'echo running slow tests; sleep 10' }
                }
            }
        }

        stage('Retry a flaky step') {
            steps {
                retry(3) {
                    sh 'test $((RANDOM % 2)) -eq 0 && echo "passed" || { echo "flaky failure"; exit 1; }'
                }
            }
        }

        stage('Approve production') {
            when { expression { params.TARGET_ENV == 'prod' } }
            steps {
                // The build pauses here until someone clicks Proceed or Abort.
                timeout(time: 10, unit: 'MINUTES') {
                    input message: "Deploy ${VERSION} to production?", ok: 'Deploy'
                }
            }
        }

        stage('Deploy') {
            steps { echo "Pretending to deploy ${VERSION} to ${params.TARGET_ENV}" }
        }
    }

    // Runs after all stages, depending on the result.
    post {
        always   { echo "Result: ${currentBuild.currentResult}" }
        success  { echo 'All green' }
        failure  { echo 'Something failed: this is where you would send an email or chat message' }
        aborted  { echo 'Someone clicked Abort, or the timeout fired' }
    }
}
