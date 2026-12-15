// Module 3: the same ideas in Scripted Pipeline.
// Scripted is plain Groovy wrapped around Jenkins steps: more freedom, fewer
// guard rails. Compare it line by line with m3-declarative-tour.Jenkinsfile.
properties([
    buildDiscarder(logRotator(numToKeepStr: '10')),
    parameters([
        choice(name: 'TARGET_ENV', choices: ['dev', 'staging', 'prod'], description: 'Where to pretend to deploy')
    ])
])

node {                                         // = agent any: grab an executor and a workspace
    def version = "1.0.${env.BUILD_NUMBER}"    // a Groovy variable, no environment block needed

    try {
        stage('Prepare') {
            echo "Building inventory-api ${version} for ${params.TARGET_ENV}"
        }

        stage('Tests') {
            parallel(
                'Fast tests': { sh 'echo running fast tests; sleep 3' },
                'Lint':       { sh 'echo linting; sleep 2' }
            )
        }

        // Ordinary Groovy control flow instead of a when directive.
        if (params.TARGET_ENV == 'prod') {
            stage('Approve production') {
                timeout(time: 10, unit: 'MINUTES') {
                    input message: "Deploy ${version} to production?"
                }
            }
        }

        stage('Deploy') {
            echo "Pretending to deploy ${version} to ${params.TARGET_ENV}"
        }
        currentBuild.result = 'SUCCESS'
    } catch (err) {
        currentBuild.result = 'FAILURE'
        throw err                              // rethrow so Jenkins marks the build failed
    } finally {
        echo "Result: ${currentBuild.result}" // = post { always { } }
    }
}
