// Module 2: your first pipeline.
// Paste this into a Pipeline job ("Pipeline script"), click Build Now, then
// open the console log and the workspace. Questions to answer afterwards:
//   - Which node and which user ran it?
//   - Where on disk is the workspace, and what is in it?
//   - Which environment variables did Jenkins give the build?
pipeline {
    agent any                       // any free executor, the built-in node for now

    stages {
        stage('Who and where') {
            steps {
                echo "Job ${env.JOB_NAME}, build #${env.BUILD_NUMBER}"
                sh '''
                    echo "node:      $NODE_NAME"
                    echo "user:      $(whoami)"
                    echo "host:      $(hostname)"
                    echo "workspace: $WORKSPACE"
                    echo "home:      $JENKINS_HOME"
                '''
            }
        }

        stage('Write a file') {
            steps {
                // Files written here stay in the workspace after the build.
                sh 'date > built-at.txt && ls -la'
                archiveArtifacts artifacts: 'built-at.txt'
            }
        }

        stage('All environment variables') {
            steps {
                sh 'env | sort'
            }
        }
    }

    post {
        success { echo 'Look in $JENKINS_HOME/jobs/<job>/builds/<n>/ on the controller to see what Jenkins stored.' }
    }
}
